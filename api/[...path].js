/**
 * Fallback Edge proxy when a Vercel host calls same-origin `/api/*`.
 * Picks the Render API based on `API_ORIGIN`, build branch (`VERCEL_GIT_COMMIT_REF`),
 * or `-git-main-` preview hostname so `main` never hits the dev API.
 */
export const config = { runtime: 'edge' }

const PASS = ['accept', 'accept-language', 'content-type', 'cookie', 'origin', 'referer', 'user-agent', 'range', 'if-none-match', 'if-modified-since', 'x-toeic-client', 'x-toeic-view-as']

function resolveProxyOrigin(incoming) {
  const explicit = String(process.env.API_ORIGIN || '').trim()
  if (explicit) return explicit.replace(/\/$/, '')
  const ref = String(process.env.VERCEL_GIT_COMMIT_REF || '').trim().toLowerCase()
  if (ref === 'main' || incoming.hostname.toLowerCase().includes('-git-main-')) {
    return 'https://toeic-api-prod.onrender.com'
  }
  return 'https://toeic-api-dev.onrender.com'
}

export default async function handler(request) {
  const incoming = new URL(request.url)
  const apiOrigin = resolveProxyOrigin(incoming)
  const target = `${apiOrigin}${incoming.pathname}${incoming.search}`
  const headers = new Headers()
  for (const name of PASS) {
    const value = request.headers.get(name)
    if (value) headers.set(name, value)
  }

  const method = request.method
  const hasBody = method !== 'GET' && method !== 'HEAD'
  const res = await fetch(target, {
    method,
    headers,
    body: hasBody ? request.body : undefined,
    redirect: 'manual',
  })
  const out = new Headers(res.headers)
  out.delete('content-encoding')
  out.delete('content-length')
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: out })
}
