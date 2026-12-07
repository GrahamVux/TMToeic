export type PageItem = number | 'ellipsis'

/**
 * Builds compact page buttons:
 * - Up to 5 pages: show every page number with no ellipsis.
 * - Over 5 pages: always show first, last, and [current-1..current+1], inserting 'ellipsis' for gaps > 1.
 */
export function buildPageItems(current: number, totalPages: number): PageItem[] {
  if (totalPages <= 0) return []
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1)
  }

  const c = Math.min(Math.max(1, Math.trunc(current)), totalPages)
  const nums = Array.from(new Set([1, c - 1, c, c + 1, totalPages]))
    .filter((n) => n >= 1 && n <= totalPages)
    .sort((a, b) => a - b)

  const items: PageItem[] = []
  for (let i = 0; i < nums.length; i++) {
    const n = nums[i]!
    if (i > 0 && n - nums[i - 1]! > 1) items.push('ellipsis')
    items.push(n)
  }
  return items
}
