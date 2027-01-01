import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, resolveApiBase } from './api'

describe('resolveApiBase', () => {
  it('stays same-origin for local hosts even when deployBranch is main', () => {
    expect(resolveApiBase(undefined, 'localhost', 'main')).toBe('/api/v1')
    expect(resolveApiBase('', '127.0.0.1', 'main')).toBe('/api/v1')
    expect(resolveApiBase(undefined, '', 'main')).toBe('/api/v1')
  })

  it('honours an explicit relative or absolute VITE_API_URL override', () => {
    expect(resolveApiBase('/api/v1/', 'toeic-prod.pages.dev', 'main')).toBe('/api/v1')
    expect(resolveApiBase('https://custom.example.com/api/v1/', 'toeic-prod.pages.dev', 'main')).toBe(
      'https://custom.example.com/api/v1',
    )
  })

  it('calls production Render directly from Cloudflare Pages', () => {
    expect(resolveApiBase(undefined, 'toeic-prod.pages.dev')).toBe('https://toeic-api-prod.onrender.com/api/v1')
    expect(resolveApiBase(undefined, 'abc.toeic-prod.pages.dev')).toBe('https://toeic-api-prod.onrender.com/api/v1')
  })

  it('routes remote hosts built on main or main-branch Vercel previews to production Render', () => {
    expect(resolveApiBase(undefined, 'tmtoeic-dev.vercel.app', 'main')).toBe('https://toeic-api-prod.onrender.com/api/v1')
    expect(resolveApiBase(undefined, 'my-prod.vercel.app', 'main')).toBe('https://toeic-api-prod.onrender.com/api/v1')
    expect(resolveApiBase(undefined, 'toeic.example.com', 'main')).toBe('https://toeic-api-prod.onrender.com/api/v1')
    expect(resolveApiBase(undefined, 'tmtoeic-dev-git-main-grxtnq.vercel.app', '')).toBe(
      'https://toeic-api-prod.onrender.com/api/v1',
    )
  })

  it('routes dev-version and tmtoeic-dev hosts to dev Render', () => {
    expect(resolveApiBase(undefined, 'tmtoeic-dev.vercel.app', '')).toBe('https://toeic-api-dev.onrender.com/api/v1')
    expect(resolveApiBase(undefined, 'tmtoeic-dev.vercel.app', 'dev-version')).toBe(
      'https://toeic-api-dev.onrender.com/api/v1',
    )
    expect(resolveApiBase(undefined, 'tmtoeic-dev-git-feature-grxtnq.vercel.app', '')).toBe(
      'https://toeic-api-dev.onrender.com/api/v1',
    )
    expect(resolveApiBase(undefined, 'preview.example.com', 'dev-version')).toBe(
      'https://toeic-api-dev.onrender.com/api/v1',
    )
  })

  it('falls back to same-origin for unknown remote hosts without a deployBranch', () => {
    expect(resolveApiBase(undefined, 'toeic.vercel.app', '')).toBe('/api/v1')
  })
})

describe('api() cold-start and transient gateway retry', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('retries non-JSON 503 Render cold-start responses on GET and POST until 200 OK', async () => {
    vi.useFakeTimers()
    const loadingHtml = () =>
      new Response('<html><body>Render - Application loading</body></html>', {
        status: 503,
        headers: { 'content-type': 'text/html' },
      })
    const okJson = () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(loadingHtml())
      .mockResolvedValueOnce(loadingHtml())
      .mockResolvedValueOnce(okJson())

    const getPromise = api<{ ok: boolean }>('/site-settings')
    await vi.runAllTimersAsync()
    await expect(getPromise).resolves.toEqual({ ok: true })
    expect(fetchSpy).toHaveBeenCalledTimes(3)

    fetchSpy.mockClear()
    fetchSpy
      .mockResolvedValueOnce(loadingHtml())
      .mockResolvedValueOnce(loadingHtml())
      .mockResolvedValueOnce(okJson())

    const postPromise = api<{ ok: boolean }>('/auth/login', {
      method: 'POST',
      body: { identifier: 'admin', password: 'pw' },
    })
    await vi.runAllTimersAsync()
    await expect(postPromise).resolves.toEqual({ ok: true })
    expect(fetchSpy).toHaveBeenCalledTimes(3)
  })

  it('does not retry JSON 500 or 503 application errors', async () => {
    vi.useFakeTimers()
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: 'INTERNAL', message: 'Boom' } }), {
        status: 503,
        headers: { 'content-type': 'application/json' },
      }),
    )

    await expect(api('/site-settings')).rejects.toMatchObject({
      status: 503,
      code: 'INTERNAL',
      message: 'Boom',
    })
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })
})
