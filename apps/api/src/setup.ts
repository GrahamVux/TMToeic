import type { INestApplication } from '@nestjs/common'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { AVATAR_MAX_BYTES, CSRF_HEADER, VIEW_AS_HEADER } from '@toeic/shared'
import cookieParser from 'cookie-parser'
import express, { type NextFunction, type Request, type Response } from 'express'
import helmet from 'helmet'
import { APP_CONFIG, type AppConfig } from './config/app-config'

export const API_PREFIX = 'api/v1'

const PAGES_ORIGIN = /^https:\/\/([a-z0-9-]+\.)?toeic-prod\.pages\.dev$/i
const VERCEL_TMTOEIC_ORIGIN =
  /^https:\/\/tmtoeic-dev(?:-(?:git-[a-z0-9-]+|[a-z0-9]{7,12})-grxtnq(?:s-projects)?|-grxtnq(?:s-projects)?)?\.vercel\.app$/i
const VERCEL_PROJECT_ORIGIN = /^https:\/\/([a-z0-9-]+)\.vercel\.app$/i
const REGEX_META = /[.+?^${}()|[\]\\]/g

/**
 * Pages and Vercel deployments call the API cross-site. Allow the known project origins,
 * configured origins (exact or `*` subdomain wildcards), and grxtnq-scoped Vercel previews
 * so branch/preview deployments stay connected even if Render env vars lag behind.
 */
export function allowedApiOrigin(origin: string, configured: string[]): boolean {
  const norm = origin.trim().replace(/\/+$/, '').toLowerCase()
  if (!norm) return false
  if (PAGES_ORIGIN.test(norm) || VERCEL_TMTOEIC_ORIGIN.test(norm)) return true

  for (const rawEntry of configured) {
    const entry = rawEntry.trim().replace(/\/+$/, '').toLowerCase()
    if (!entry) continue
    if (norm === entry) return true
    if (entry.includes('*')) {
      const pattern = entry.replace(REGEX_META, '\\$&').replace(/\*/g, '[a-z0-9-]+')
      if (new RegExp(`^${pattern}$`).test(norm)) return true
    }
    const vercelMatch = VERCEL_PROJECT_ORIGIN.exec(entry)
    if (vercelMatch) {
      const proj = vercelMatch[1]
      const scoped = new RegExp(
        `^https://${proj}(?:-(?:git-[a-z0-9-]+|[a-z0-9]{7,12})-grxtnq(?:s-projects)?|-grxtnq(?:s-projects)?)\\.vercel\\.app$`,
      )
      if (scoped.test(norm)) return true
    }
  }
  return false
}

/** Shared by main.ts and e2e tests so tests exercise the real HTTP pipeline. */
export function configureApp(app: INestApplication) {
  const config = app.get<AppConfig>(APP_CONFIG)
  const http = app as NestExpressApplication

  if (config.isProd) http.set('trust proxy', 1) // real client IP behind Cloud Run/Render/Railway proxies
  http.disable('x-powered-by')

  app.setGlobalPrefix(API_PREFIX)
  http.use(`/${API_PREFIX}/me/avatar`, express.raw({ type: () => true, limit: AVATAR_MAX_BYTES }))
  // Gemini's Listening JSON is a few hundred kilobytes; the photographed PDF beside it is several megabytes.
  http.use((req: Request, res: Response, next: NextFunction) => {
    const path = req.path.split('?')[0] ?? req.path
    if (req.method === 'POST' && /\/exams\/import-listening-scan(?:\/preview)?$/.test(path)) {
      return express.raw({ type: () => true, limit: '80mb' })(req, res, next)
    }
    next()
  })
  http.useBodyParser('json', { limit: '5mb' })
  // Listening recordings are posted as raw bytes, not JSON (the 5mb JSON parser would reject a full test).
  http.use((req: Request, res: Response, next: NextFunction) => {
    const path = req.path.split('?')[0] ?? req.path
    if (req.method === 'POST' && /\/(?:exams\/[^/]+\/audio\/file|assignments\/[^/]+\/(?:audio\/file|images)|study\/vocab\/(?:import|preview)|study\/notebook\/import|study\/grammar\/[^/]+\/pdf|users\/students\/import)$/.test(path)) {
      return express.raw({ type: () => true, limit: '80mb' })(req, res, next)
    }
    next()
  })
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }))
  app.use(cookieParser())
  app.enableCors({
    origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean | string) => void) => {
      if (!origin) callback(null, true)
      else callback(null, allowedApiOrigin(origin, config.corsOrigins) ? origin : false)
    },
    credentials: true,
    allowedHeaders: ['Content-Type', CSRF_HEADER, VIEW_AS_HEADER],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  })
  app.enableShutdownHooks()
  return app
}
