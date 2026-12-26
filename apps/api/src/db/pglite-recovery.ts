import { randomUUID } from 'node:crypto'
import {
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const PG_CONTROL_VERSION_17 = 1700
const PG_CONTROL_CRC_OFFSET = 288
const CHECKPOINT_OFFSET = 40
const CHECKPOINT_SIZE = 0x58 // 88 bytes
const XLOG_LONG_PHD_SIZE = 40
const XLOG_RECORD_HEADER_SIZE = 24
const XLOG_CHECKPOINT_TOTAL_LEN = XLOG_RECORD_HEADER_SIZE + 2 + CHECKPOINT_SIZE // 114 (0x72)
const XLP_MAGIC_17 = 0xd116
const XLP_LONG_HEADER = 0x0002
const XLR_BLOCK_ID_DATA_SHORT = 0xff
const DB_SHUTDOWNED = 1
const CLOG_XACTS_PER_PAGE = 32768 // 8192 * 4
const SLRU_PAGES_PER_SEGMENT = 32
const CLOG_XACTS_PER_SEGMENT = CLOG_XACTS_PER_PAGE * SLRU_PAGES_PER_SEGMENT // 1,048,576
const CLOG_PAGE_SIZE = 8192

const CRC32C_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let crc = i
    for (let j = 0; j < 8; j++) {
      crc = crc & 1 ? (crc >>> 1) ^ 0x82f63b78 : crc >>> 1
    }
    table[i] = crc >>> 0
  }
  return table
})()

function crc32cUpdate(crc: number, buf: Uint8Array): number {
  let out = crc >>> 0
  for (let i = 0; i < buf.length; i++) {
    out = (CRC32C_TABLE[(out ^ buf[i]!) & 0xff]! ^ (out >>> 8)) >>> 0
  }
  return out
}

function crc32c(buf: Uint8Array): number {
  return (crc32cUpdate(0xffffffff, buf) ^ 0xffffffff) >>> 0
}

type LockPayload = {
  pid: number
  token: string
  startedAt: string
}

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false
  if (pid === process.pid) return true
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EPERM'
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms))
}

/**
 * Acquire an exclusive OS-level sibling lock (`<dir>.lock`) before opening a
 * disk-backed PGlite directory so two Node processes cannot corrupt `pg_wal`.
 */
export async function acquirePgliteLock(
  dir: string,
  options?: { timeoutMs?: number; retryMs?: number },
): Promise<() => void> {
  const resolvedDir = resolve(dir)
  const lockPath = `${resolvedDir}.lock`
  const timeoutMs = options?.timeoutMs ?? 3000
  const retryMs = options?.retryMs ?? 150
  const token = randomUUID()
  const deadline = Date.now() + timeoutMs

  mkdirSync(dirname(lockPath), { recursive: true })

  while (true) {
    try {
      const fd = openSync(lockPath, 'wx')
      try {
        const payload: LockPayload = {
          pid: process.pid,
          token,
          startedAt: new Date().toISOString(),
        }
        writeFileSync(fd, JSON.stringify(payload), 'utf8')
      } finally {
        closeSync(fd)
      }
      break
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code
      if (code !== 'EEXIST') throw err

      let existing: Partial<LockPayload> | null = null
      let mtimeMs = 0
      try {
        const raw = readFileSync(lockPath, 'utf8')
        mtimeMs = statSync(lockPath).mtimeMs
        existing = JSON.parse(raw) as Partial<LockPayload>
      } catch (readErr) {
        if ((readErr as NodeJS.ErrnoException).code === 'ENOENT') {
          continue
        }
        // Malformed/empty lock file: only treat as stale if older than 1s.
        if (mtimeMs && Date.now() - mtimeMs > 1000) {
          rmSync(lockPath, { force: true })
          continue
        }
      }

      if (existing && typeof existing.pid === 'number') {
        if (!isPidAlive(existing.pid)) {
          rmSync(lockPath, { force: true })
          continue
        }
        if (Date.now() >= deadline) {
          throw new Error(
            `PGlite directory "${resolvedDir}" is already locked by running process PID ${existing.pid} (${lockPath}). Stop the running API server or use HTTP mode before opening PGlite directly.`,
          )
        }
      } else if (Date.now() >= deadline) {
        throw new Error(
          `PGlite directory "${resolvedDir}" is already locked (${lockPath}). Stop the running API server or use HTTP mode before opening PGlite directly.`,
        )
      }

      await sleep(retryMs)
    }
  }

  let released = false
  const release = () => {
    if (released) return
    released = true
    process.removeListener('exit', release)
    try {
      const raw = readFileSync(lockPath, 'utf8')
      const parsed = JSON.parse(raw) as Partial<LockPayload>
      if (parsed.token === token) {
        rmSync(lockPath, { force: true })
      }
    } catch {
      // Lock file already removed or unreadable; nothing to clean up.
    }
  }

  process.once('exit', release)
  return release
}

function clearDirectoryFiles(dirPath: string): void {
  if (!existsSync(dirPath)) return
  for (const name of readdirSync(dirPath)) {
    const full = join(dirPath, name)
    const st = statSync(full)
    if (st.isFile()) {
      unlinkSync(full)
    } else if (st.isDirectory()) {
      clearDirectoryFiles(full)
    }
  }
}

function ensureClogCoversXid(dir: string, nextXid: bigint): void {
  const xidNum = Number(nextXid)
  const segIdx = Math.floor(xidNum / CLOG_XACTS_PER_SEGMENT)
  const segName = segIdx.toString(16).toUpperCase().padStart(4, '0')
  const xactDir = join(dir, 'pg_xact')
  mkdirSync(xactDir, { recursive: true })
  const segFile = join(xactDir, segName)
  const pageInSeg = Math.floor((xidNum % CLOG_XACTS_PER_SEGMENT) / CLOG_XACTS_PER_PAGE)
  const minBytes = (pageInSeg + 1) * CLOG_PAGE_SIZE

  if (!existsSync(segFile)) {
    writeFileSync(segFile, Buffer.alloc(minBytes, 0))
    return
  }
  const existing = readFileSync(segFile)
  if (existing.length < minBytes) {
    const padded = Buffer.alloc(minBytes, 0)
    existing.copy(padded, 0)
    writeFileSync(segFile, padded)
  }
}

/**
 * Perform a PostgreSQL 17 WAL checkpoint reset (equivalent to `pg_resetwal`)
 * on a disk-backed PGlite directory whose `pg_wal` checkpoint was torn.
 */
export function resetPgliteWal(dir: string): void {
  const resolvedDir = resolve(dir)
  const versionPath = join(resolvedDir, 'PG_VERSION')
  if (!existsSync(versionPath)) {
    throw new Error(`Cannot reset PGlite WAL: missing PG_VERSION in "${resolvedDir}"`)
  }
  const pgVersion = readFileSync(versionPath, 'utf8').trim()
  if (pgVersion !== '17') {
    throw new Error(`Unsupported PGlite PG_VERSION "${pgVersion}" in "${resolvedDir}" (expected 17)`)
  }

  const ctrlPath = join(resolvedDir, 'global', 'pg_control')
  const ctrl = Buffer.from(readFileSync(ctrlPath))
  if (ctrl.length < PG_CONTROL_CRC_OFFSET + 8) {
    throw new Error(`Invalid pg_control size (${ctrl.length} bytes) in "${resolvedDir}"`)
  }
  const controlVersion = ctrl.readUInt32LE(8)
  if (controlVersion !== PG_CONTROL_VERSION_17) {
    throw new Error(`Unsupported pg_control_version ${controlVersion} in "${resolvedDir}" (expected ${PG_CONTROL_VERSION_17})`)
  }
  const storedCrc = ctrl.readUInt32LE(PG_CONTROL_CRC_OFFSET)
  const computedCrc = crc32c(ctrl.subarray(0, PG_CONTROL_CRC_OFFSET))
  if (storedCrc !== computedCrc) {
    throw new Error(`pg_control CRC mismatch in "${resolvedDir}" (stored=${storedCrc.toString(16)}, computed=${computedCrc.toString(16)})`)
  }

  copyFileSync(ctrlPath, join(resolvedDir, 'global', 'pg_control.bak'))

  const tli = ctrl.readUInt32LE(48) || 1
  const xlogBlckSz = ctrl.readUInt32LE(224) || 8192
  const walSegSize = ctrl.readUInt32LE(228) || 1048576

  const walDir = join(resolvedDir, 'pg_wal')
  mkdirSync(walDir, { recursive: true })
  const segsPerXlogId = 0x100000000n / BigInt(walSegSize)
  let maxSegNo = 0n
  for (const name of readdirSync(walDir)) {
    if (!/^[0-9A-F]{24}$/i.test(name)) continue
    const logId = BigInt(`0x${name.slice(8, 16)}`)
    const segId = BigInt(`0x${name.slice(16, 24)}`)
    const segNo = logId * segsPerXlogId + segId
    if (segNo > maxSegNo) maxSegNo = segNo
  }

  const newSegNo = maxSegNo + 1n
  const pageAddr = newSegNo * BigInt(walSegSize)
  const recAddr = pageAddr + BigInt(XLOG_LONG_PHD_SIZE)

  const nowSec = BigInt(Math.floor(Date.now() / 1000))
  const newNextXid = ctrl.readBigUInt64LE(64) + 2048n
  const newNextOid = ctrl.readUInt32LE(72) + 8192

  ctrl.writeUInt32LE(DB_SHUTDOWNED, 16)
  ctrl.writeBigInt64LE(nowSec, 24)
  ctrl.writeBigUInt64LE(recAddr, 32)
  ctrl.writeBigUInt64LE(recAddr, CHECKPOINT_OFFSET)
  ctrl.writeBigUInt64LE(newNextXid, 64)
  ctrl.writeUInt32LE(newNextOid, 72)
  ctrl.writeBigInt64LE(nowSec, 104)
  // Clear minRecoveryPoint / backupStartPoint / backupEndPoint (offsets 136..168).
  ctrl.fill(0, 136, 168)
  ctrl.writeUInt32LE(crc32c(ctrl.subarray(0, PG_CONTROL_CRC_OFFSET)), PG_CONTROL_CRC_OFFSET)

  ensureClogCoversXid(resolvedDir, newNextXid)

  const wal = Buffer.alloc(walSegSize, 0)
  wal.writeUInt16LE(XLP_MAGIC_17, 0)
  wal.writeUInt16LE(XLP_LONG_HEADER, 2)
  wal.writeUInt32LE(tli, 4)
  wal.writeBigUInt64LE(pageAddr, 8)
  wal.writeBigUInt64LE(0n, 16)
  ctrl.copy(wal, 24, 0, 8)
  wal.writeUInt32LE(walSegSize, 32)
  wal.writeUInt32LE(xlogBlckSz, 36)

  const xrec = wal.subarray(XLOG_LONG_PHD_SIZE, XLOG_LONG_PHD_SIZE + XLOG_CHECKPOINT_TOTAL_LEN)
  xrec.writeUInt32LE(XLOG_CHECKPOINT_TOTAL_LEN, 0)
  xrec.writeUInt32LE(0, 4)
  xrec.writeBigUInt64LE(0n, 8)
  xrec.writeUInt8(0x00, 16) // XLOG_CHECKPOINT_SHUTDOWN
  xrec.writeUInt8(0x00, 17) // RM_XLOG_ID
  xrec.writeUInt16LE(0, 18)
  xrec.writeUInt8(XLR_BLOCK_ID_DATA_SHORT, 24)
  xrec.writeUInt8(CHECKPOINT_SIZE, 25)
  ctrl.copy(xrec, 26, CHECKPOINT_OFFSET, CHECKPOINT_OFFSET + CHECKPOINT_SIZE)

  // PostgreSQL computes XLogRecord CRC-32C over payload [24..] first, then header [0..20].
  let xcrc = crc32cUpdate(0xffffffff, xrec.subarray(XLOG_RECORD_HEADER_SIZE))
  xcrc = (crc32cUpdate(xcrc, xrec.subarray(0, 20)) ^ 0xffffffff) >>> 0
  xrec.writeUInt32LE(xcrc, 20)

  const tliHex = tli.toString(16).toUpperCase().padStart(8, '0')
  const logIdHex = (newSegNo / segsPerXlogId).toString(16).toUpperCase().padStart(8, '0')
  const logSegHex = (newSegNo % segsPerXlogId).toString(16).toUpperCase().padStart(8, '0')
  const newWalPath = join(walDir, `${tliHex}${logIdHex}${logSegHex}`)

  clearDirectoryFiles(walDir)
  writeFileSync(newWalPath, wal)
  writeFileSync(ctrlPath, ctrl)
  rmSync(join(resolvedDir, 'postmaster.pid'), { force: true })
}
