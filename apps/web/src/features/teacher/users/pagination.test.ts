import { describe, expect, it } from 'vitest'
import { buildPageItems } from './pagination'

describe('buildPageItems', () => {
  it('returns empty for non-positive total pages', () => {
    expect(buildPageItems(1, 0)).toEqual([])
    expect(buildPageItems(1, -2)).toEqual([])
  })

  it('shows all pages without ellipsis when totalPages <= 5', () => {
    expect(buildPageItems(1, 1)).toEqual([1])
    expect(buildPageItems(2, 5)).toEqual([1, 2, 3, 4, 5])
  })

  it('collapses pages with ellipsis when totalPages > 5', () => {
    expect(buildPageItems(1, 10)).toEqual([1, 2, 'ellipsis', 10])
    expect(buildPageItems(2, 10)).toEqual([1, 2, 3, 'ellipsis', 10])
    expect(buildPageItems(5, 10)).toEqual([1, 'ellipsis', 4, 5, 6, 'ellipsis', 10])
    expect(buildPageItems(9, 10)).toEqual([1, 'ellipsis', 8, 9, 10])
    expect(buildPageItems(10, 10)).toEqual([1, 'ellipsis', 9, 10])
  })

  it('clamps out-of-range current page', () => {
    expect(buildPageItems(0, 8)).toEqual([1, 2, 'ellipsis', 8])
    expect(buildPageItems(99, 8)).toEqual([1, 'ellipsis', 7, 8])
  })
})
