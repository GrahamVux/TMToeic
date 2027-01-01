import { loadConfig } from './config/app-config'
import { allowedApiOrigin } from './setup'

describe('loadConfig CORS normalization', () => {
  it('trims whitespace and strips trailing slashes from CORS_ORIGINS entries', () => {
    const cfg = loadConfig({
      NODE_ENV: 'development',
      CORS_ORIGINS: ' https://example.com/ , https://foo.app/// , http://localhost:5173/ ',
    })
    expect(cfg.corsOrigins).toEqual([
      'https://example.com',
      'https://foo.app',
      'http://localhost:5173',
    ])
  })
})

describe('allowedApiOrigin', () => {
  it('allows exact configured origins case-insensitively and ignores trailing slashes', () => {
    const configured = ['https://toeic-prod.pages.dev', 'https://App.Example.com']
    expect(allowedApiOrigin('https://toeic-prod.pages.dev/', configured)).toBe(true)
    expect(allowedApiOrigin('https://app.example.com/', configured)).toBe(true)
    expect(allowedApiOrigin('https://APP.EXAMPLE.COM', configured)).toBe(true)
  })

  it('allows wildcard subdomain patterns in configured origins', () => {
    const configured = ['https://*.example.com']
    expect(allowedApiOrigin('https://app.example.com', configured)).toBe(true)
    expect(allowedApiOrigin('https://a.b.example.com', configured)).toBe(false)
    expect(allowedApiOrigin('http://app.example.com', configured)).toBe(false)
  })

  it('allows Cloudflare Pages production and preview origins', () => {
    expect(allowedApiOrigin('https://toeic-prod.pages.dev', [])).toBe(true)
    expect(allowedApiOrigin('https://99976c49.toeic-prod.pages.dev', [])).toBe(true)
  })

  it('allows tmtoeic-dev Vercel production and grxtnq preview/branch origins', () => {
    expect(allowedApiOrigin('https://tmtoeic-dev.vercel.app', [])).toBe(true)
    expect(allowedApiOrigin('https://tmtoeic-dev-grxtnq.vercel.app', [])).toBe(true)
    expect(allowedApiOrigin('https://tmtoeic-dev-git-main-grxtnq.vercel.app', [])).toBe(true)
    expect(allowedApiOrigin('https://tmtoeic-dev-g5ftd4olg-grxtnq.vercel.app', [])).toBe(true)
    expect(allowedApiOrigin('https://tmtoeic-dev-git-dev-version-grxtnqs-projects.vercel.app', [])).toBe(true)
  })

  it('allows grxtnq-scoped Vercel preview URLs for any configured *.vercel.app project', () => {
    const configured = ['https://tmtoeic-prod.vercel.app']
    expect(allowedApiOrigin('https://tmtoeic-prod-git-main-grxtnq.vercel.app', configured)).toBe(true)
    expect(allowedApiOrigin('https://tmtoeic-prod-abc123def-grxtnqs-projects.vercel.app', configured)).toBe(true)
  })

  it('rejects untrusted origins', () => {
    const configured = ['https://tmtoeic-prod.vercel.app']
    expect(allowedApiOrigin('', configured)).toBe(false)
    expect(allowedApiOrigin('https://evil.vercel.app', configured)).toBe(false)
    expect(allowedApiOrigin('https://tmtoeic-dev-evil.vercel.app', configured)).toBe(false)
    expect(allowedApiOrigin('https://tmtoeic-dev-git-main-otheruser.vercel.app', configured)).toBe(false)
    expect(allowedApiOrigin('https://evil-toeic-prod.pages.dev', configured)).toBe(false)
    expect(allowedApiOrigin('http://toeic-prod.pages.dev', configured)).toBe(false)
  })
})
