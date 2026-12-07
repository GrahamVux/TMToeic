export function pad(n: number): string {
  return String(n).padStart(2, '0')
}

export function dateKey(d: Date): number {
  return d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate()
}

export function parseLocalValue(value: string, nowMs = Date.now()): { date: Date; hour: number; minute: number } {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim())
  if (m) {
    const year = Number(m[1])
    const month = Number(m[2]) - 1
    const day = Number(m[3])
    const d = new Date(year, month, day)
    if (d.getFullYear() === year && d.getMonth() === month && d.getDate() === day) {
      return { date: d, hour: Math.min(23, Number(m[4])), minute: Math.min(59, Number(m[5])) }
    }
  }
  const fallback = new Date(nowMs + 3 * 86_400_000)
  return {
    date: new Date(fallback.getFullYear(), fallback.getMonth(), fallback.getDate()),
    hour: fallback.getHours(),
    minute: fallback.getMinutes(),
  }
}

export function formatValue(date: Date, hour: number, minute: number): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(hour)}:${pad(minute)}`
}

export function formatReadable(date: Date, hour: number, minute: number): string {
  const wd = date.getDay() === 0 ? 'CN' : `T${date.getDay() + 1}`
  return `${wd}, ${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} · ${pad(hour)}:${pad(minute)}`
}
