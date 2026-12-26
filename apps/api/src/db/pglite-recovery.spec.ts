import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { eq } from 'drizzle-orm'
import { createDb } from './database.module'
import { acquirePgliteLock } from './pglite-recovery'
import { users } from './schema'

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

function crc32c(buf: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    crc = (CRC32C_TABLE[(crc ^ buf[i]!) & 0xff]! ^ (crc >>> 8)) >>> 0
  }
  return (crc ^ 0xffffffff) >>> 0
}

function corruptCheckpointWal(dir: string) {
  const ctrlPath = join(dir, 'global', 'pg_control')
  const ctrl = Buffer.from(readFileSync(ctrlPath))
  const tli = ctrl.readUInt32LE(48) || 1
  const walSegSize = ctrl.readUInt32LE(228) || 1048576
  const checkPointLsn = ctrl.readBigUInt64LE(32)

  // Mark cluster as DB_IN_PRODUCTION (6) with valid pg_control CRC so Postgres tries to read the checkpoint WAL record.
  ctrl.writeUInt32LE(6, 16)
  ctrl.writeUInt32LE(crc32c(ctrl.subarray(0, 288)), 288)
  writeFileSync(ctrlPath, ctrl)

  const segNo = checkPointLsn / BigInt(walSegSize)
  const segOffset = Number(checkPointLsn % BigInt(walSegSize))
  const segsPerXlogId = 0x100000000n / BigInt(walSegSize)
  const tliHex = tli.toString(16).toUpperCase().padStart(8, '0')
  const logIdHex = (segNo / segsPerXlogId).toString(16).toUpperCase().padStart(8, '0')
  const logSegHex = (segNo % segsPerXlogId).toString(16).toUpperCase().padStart(8, '0')
  const walPath = join(dir, 'pg_wal', `${tliHex}${logIdHex}${logSegHex}`)

  const wal = Buffer.from(readFileSync(walPath))
  Buffer.from('CORRUPTED_CHECKPOINT_RECORD_DATA').copy(wal, segOffset)
  writeFileSync(walPath, wal)
}

describe('PGlite lock & WAL recovery', () => {
  const tempDirs: string[] = []

  function makeTempDir() {
    const dir = mkdtempSync(join(tmpdir(), 'toeic-pglite-'))
    tempDirs.push(dir)
    return dir
  }

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!
      rmSync(dir, { recursive: true, force: true })
      rmSync(`${dir}.lock`, { force: true })
    }
  })

  it('recovers from torn WAL checkpoint without losing checkpointed data', async () => {
    const dir = makeTempDir()
    const handle1 = await createDb({ pgliteDir: dir, autoMigrate: true, isProd: false })
    await handle1.db.insert(users).values({
      username: 'recovered-user',
      passwordHash: 'hash',
      fullName: 'Recovered User',
      role: 'STUDENT',
    })
    await handle1.close()

    corruptCheckpointWal(dir)

    // Confirm raw PGlite cannot open the corrupted directory on its own.
    const raw = new PGlite(dir)
    await expect(raw.waitReady).rejects.toThrow()
    await raw.close().catch(() => {})

    // createDb() should self-heal via resetPgliteWal() and preserve the checkpointed row.
    const handle2 = await createDb({ pgliteDir: dir, autoMigrate: true, isProd: false })
    try {
      const found = await handle2.db.select().from(users).where(eq(users.username, 'recovered-user'))
      expect(found).toHaveLength(1)
      expect(found[0]!.fullName).toBe('Recovered User')

      await handle2.db.insert(users).values({
        username: 'post-recovery-user',
        passwordHash: 'hash',
        fullName: 'Post Recovery User',
        role: 'STUDENT',
      })
      const postFound = await handle2.db.select().from(users).where(eq(users.username, 'post-recovery-user'))
      expect(postFound).toHaveLength(1)
    } finally {
      await handle2.close()
    }
  })

  it('prevents concurrent processes/instances from opening the same PGlite directory', async () => {
    const dir = makeTempDir()
    const handle1 = await createDb({ pgliteDir: dir, autoMigrate: true, isProd: false })
    try {
      await expect(acquirePgliteLock(dir, { timeoutMs: 200, retryMs: 50 })).rejects.toThrow(
        /already locked by running process PID/,
      )
    } finally {
      await handle1.close()
    }

    const handle2 = await createDb({ pgliteDir: dir, autoMigrate: true, isProd: false })
    await handle2.close()
  })
})
