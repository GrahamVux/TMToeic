import { Spinner } from '@/components/ui/LoadingScreen'
import { cn } from '@/lib/cn'
import {
  PET_RARITY_META,
  effectivePetDisplayStage,
  getPetSkinDef,
  getPetSpeciesDef,
  petManifestUrl,
  petModelFilename,
  petModelUrl,
  petThumbUrl,
  type PetCompanionSummaryDto,
  type PetSkinId,
  type PetSpeciesId,
  type PetStage,
} from '@toeic/shared'
import { useEffect, useRef, useState } from 'react'

const PET_ASSETS_BASE = (import.meta.env.VITE_PET_ASSETS_BASE_URL as string | undefined)?.trim() || undefined

let manifestPromise: Promise<Set<string>> | null = null
let modelViewerLoaded = false

function toStringSet(arr: unknown): Set<string> {
  if (!Array.isArray(arr)) return new Set<string>()
  return new Set(arr.filter((x): x is string => typeof x === 'string'))
}

function loadModelManifest(): Promise<Set<string>> {
  if (!manifestPromise) {
    manifestPromise = fetch(petManifestUrl(PET_ASSETS_BASE))
      .then(async (res) => {
        if (!res.ok) throw new Error(`Manifest HTTP ${res.status}`)
        const data = (await res.json()) as { models?: unknown }
        return toStringSet(data.models)
      })
      .catch(() => {
        manifestPromise = null
        return new Set<string>()
      })
  }
  return manifestPromise
}

export function PetModelViewer({
  speciesId,
  stage,
  skinId = 'none',
  size = 'md',
  interactive = true,
  mode,
  className,
}: {
  speciesId: PetSpeciesId | string
  stage: PetStage
  skinId?: PetSkinId | string
  size?: 'xs' | 'sm' | 'md' | 'lg'
  interactive?: boolean
  mode?: '3d' | '2d'
  className?: string
}) {
  const species = getPetSpeciesDef(speciesId)
  const skin = getPetSkinDef(skinId)
  const filename = petModelFilename(species.id, stage)
  const thumbUrl = petThumbUrl(species.id, stage, PET_ASSETS_BASE)
  const use3d = (mode ?? (size === 'xs' || !interactive ? '2d' : '3d')) === '3d'
  const [modelSrc, setModelSrc] = useState<string | null>(null)
  const [checkingManifest, setCheckingManifest] = useState(use3d)
  const [viewerReady, setViewerReady] = useState(modelViewerLoaded)
  const [modelLoaded, setModelLoaded] = useState(false)
  const [failedThumbUrl, setFailedThumbUrl] = useState<string | null>(null)
  const thumbFailed = failedThumbUrl === thumbUrl
  const viewerRef = useRef<HTMLElement | null>(null)
  const reducedMotion =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false

  useEffect(() => {
    if (!use3d) {
      setModelSrc(null)
      setCheckingManifest(false)
      setModelLoaded(false)
      return
    }
    let alive = true
    let rafId = 0
    let timerId = 0
    setCheckingManifest(true)
    setModelLoaded(false)

    rafId = window.requestAnimationFrame(() => {
      timerId = window.setTimeout(() => {
        void loadModelManifest().then((manifest) => {
          if (!alive) return
          const src = manifest.has(filename) ? petModelUrl(species.id, stage, PET_ASSETS_BASE) : null
          setModelSrc(src)
          setCheckingManifest(false)
          if (src && !modelViewerLoaded) {
            void import('@google/model-viewer').then(() => {
              modelViewerLoaded = true
              if (alive) setViewerReady(true)
            })
          }
        })
      }, 0)
    })

    return () => {
      alive = false
      if (rafId) window.cancelAnimationFrame(rafId)
      if (timerId) window.clearTimeout(timerId)
    }
  }, [use3d, filename, species.id, stage])

  useEffect(() => {
    const el = viewerRef.current
    if (!el || !use3d || !modelSrc || !viewerReady) return
    const onLoad = () => setModelLoaded(true)
    const onError = () => {
      setModelSrc(null)
      setModelLoaded(false)
    }
    el.addEventListener('load', onLoad)
    el.addEventListener('error', onError)
    return () => {
      el.removeEventListener('load', onLoad)
      el.removeEventListener('error', onError)
    }
  }, [use3d, modelSrc, viewerReady])

  const show3dSpinner = use3d && (checkingManifest || (Boolean(modelSrc) && (!viewerReady || !modelLoaded)))

  const isMini = size === 'xs'
  const dim =
    isMini
      ? 'size-10 rounded-full overflow-hidden'
      : size === 'sm'
        ? 'h-24 w-24 rounded-3xl'
        : size === 'lg'
          ? 'h-56 w-56 rounded-3xl sm:h-64 sm:w-64'
          : 'h-36 w-36 rounded-3xl'
  const hasSkin = skin.id !== 'none'

  return (
    <div
      className={cn(
        'relative flex shrink-0 items-center justify-center transition-transform duration-300',
        dim,
        className,
      )}
      style={{
        background: `radial-gradient(circle at 50% 42%, ${species.palette.glow}, transparent 72%)`,
        boxShadow: hasSkin
          ? isMini
            ? `0 0 0 1.5px ${skin.ring}`
            : `0 0 0 2px ${skin.ring}, 0 12px 32px -12px ${skin.ring}`
          : undefined,
      }}
    >
      {/* Exclusive Leaderboard Skin Aura Ring */}
      {hasSkin ? (
        <div
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute border-dashed opacity-75',
            isMini ? 'inset-0.5 rounded-full border' : 'inset-1.5 rounded-[1.35rem] border-2',
          )}
          style={{ borderColor: skin.ring }}
        />
      ) : null}

      {/* Exclusive Leaderboard Skin Crown / Crest */}
      {!isMini && hasSkin && skin.badge ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-2.5 right-2 z-20 flex size-7 items-center justify-center rounded-full border bg-cream text-sm shadow-sm"
          style={{ borderColor: skin.ring }}
          title={skin.name}
        >
          {skin.badge}
        </span>
      ) : null}

      {!use3d || !modelSrc || !viewerReady || !modelLoaded ? (
        !thumbFailed ? (
          <img
            src={thumbUrl}
            alt={`${species.stages[stage - 1].name} (Bậc ${stage})`}
            loading={isMini || use3d ? 'eager' : 'lazy'}
            decoding="async"
            draggable={false}
            onError={() => setFailedThumbUrl(thumbUrl)}
            className={cn(
              'relative z-10 object-contain select-none',
              isMini
                ? 'h-[92%] w-[92%]'
                : 'h-[88%] w-[88%] drop-shadow-[0_10px_16px_rgba(15,23,42,0.22)]',
            )}
          />
        ) : (
          <ProceduralPetFigure speciesId={species.id} stage={stage} skinRing={hasSkin ? skin.ring : null} />
        )
      ) : null}

      {use3d && modelSrc && viewerReady ? (
        <model-viewer
          ref={viewerRef}
          src={modelSrc}
          alt={`${species.stages[stage - 1].name} (Bậc ${stage})`}
          camera-controls={interactive ? true : undefined}
          auto-rotate={interactive || !reducedMotion ? true : undefined}
          disable-zoom={!interactive ? true : undefined}
          rotation-per-second={!interactive ? '24deg' : undefined}
          shadow-intensity={interactive ? '1' : '0.6'}
          exposure="1"
          interaction-prompt="none"
          className={cn(
            'relative z-10 h-full w-full transition-opacity duration-200',
            modelLoaded ? 'opacity-100' : 'pointer-events-none absolute inset-0 opacity-0',
            !interactive && 'pointer-events-none',
          )}
        />
      ) : null}

      {show3dSpinner ? (
        <span
          role="status"
          aria-label="Đang tải mô hình 3D"
          className="pointer-events-none absolute right-2 bottom-2 z-20 inline-flex items-center gap-1.5 rounded-full border border-gold/45 bg-cream/90 px-2 py-1 text-[11px] font-semibold text-ink-soft shadow-xs"
        >
          <Spinner size="xs" />
          <span>3D</span>
        </span>
      ) : null}
    </div>
  )
}

function ProceduralPetFigure({
  speciesId,
  stage,
  skinRing,
}: {
  speciesId: string
  stage: PetStage
  skinRing: string | null
}) {
  const sp = getPetSpeciesDef(speciesId)
  const { primary, secondary, accent } = sp.palette
  const scale = stage === 1 ? 0.84 : stage === 2 ? 0.94 : 1.04

  return (
    <svg
      viewBox="0 0 160 160"
      className="relative z-10 h-[86%] w-[86%] drop-shadow-[0_10px_16px_rgba(15,23,42,0.18)]"
      aria-label={`${sp.stages[stage - 1].name} bậc ${stage}`}
    >
      <defs>
        <radialGradient id={`pet-body-${speciesId}-${stage}`} cx="38%" cy="30%" r="70%">
          <stop offset="0%" stopColor={secondary} />
          <stop offset="55%" stopColor={primary} />
          <stop offset="100%" stopColor={accent} />
        </radialGradient>
      </defs>

      {/* Pedestal shadow */}
      <ellipse cx="80" cy="138" rx={stage === 3 ? 46 : 38} ry="10" fill={skinRing ?? primary} opacity="0.24" />

      <g transform={`translate(80 84) scale(${scale}) translate(-80 -84)`}>
        {/* Stage 2+ wings / fins / mane */}
        {stage >= 2 ? (
          <g opacity="0.92">
            <path d="M40 84 C16 62, 14 96, 38 104 Z" fill={secondary} stroke={accent} strokeWidth="2.5" />
            <path d="M120 84 C144 62, 146 96, 122 104 Z" fill={secondary} stroke={accent} strokeWidth="2.5" />
          </g>
        ) : null}

        {/* Stage 3 celestial halo / crest */}
        {stage === 3 ? (
          <g>
            <circle cx="80" cy="78" r="54" fill="none" stroke={skinRing ?? secondary} strokeWidth="2.5" strokeDasharray="6 6" opacity="0.7" />
            <path d="M62 34 L70 16 L80 28 L90 16 L98 34 Z" fill={skinRing ?? secondary} stroke={accent} strokeWidth="2" />
          </g>
        ) : null}

        {/* Ears / horns */}
        <path d="M52 54 L44 30 L66 44 Z" fill={primary} stroke={accent} strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M108 54 L116 30 L94 44 Z" fill={primary} stroke={accent} strokeWidth="2.5" strokeLinejoin="round" />

        {/* Core 3D sphere body */}
        <ellipse cx="80" cy="86" rx="40" ry="38" fill={`url(#pet-body-${speciesId}-${stage})`} stroke={accent} strokeWidth="2.5" />
        {/* Belly highlight */}
        <ellipse cx="80" cy="98" rx="22" ry="16" fill={secondary} opacity="0.55" />

        {/* Expressive eyes */}
        <circle cx="65" cy="78" r="6" fill="#0f172a" />
        <circle cx="95" cy="78" r="6" fill="#0f172a" />
        <circle cx="63" cy="76" r="2.2" fill="#ffffff" />
        <circle cx="93" cy="76" r="2.2" fill="#ffffff" />

        {/* Smile */}
        <path d="M72 91 Q80 98 88 91" fill="none" stroke="#0f172a" strokeWidth="2.8" strokeLinecap="round" />
      </g>
    </svg>
  )
}

export function PetMiniBadge({ pet, className }: { pet: PetCompanionSummaryDto; className?: string }) {
  const species = getPetSpeciesDef(pet.speciesId)
  const shownStage = effectivePetDisplayStage(pet.stage, pet.displayStage)
  const stageDef = species.stages[shownStage - 1]
  const rarity = PET_RARITY_META[pet.rarity]
  const skin = getPetSkinDef(pet.equippedSkinId)
  const displayName = pet.nickname || stageDef.name

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold',
        className,
      )}
      style={{
        borderColor: skin.id !== 'none' ? skin.ring : rarity.border,
        backgroundColor: rarity.bg,
        color: rarity.ink,
      }}
      title={`${displayName} • Lv.${pet.level} • Bậc ${pet.stage}${skin.id !== 'none' ? ` • ${skin.name}` : ''}`}
    >
      <span
        className="inline-block size-2 rounded-full"
        style={{ backgroundColor: species.palette.primary }}
        aria-hidden="true"
      />
      <span className="max-w-[9rem] truncate">{displayName}</span>
      <span className="opacity-75">Lv.{pet.level}</span>
      {skin.badge ? <span aria-hidden="true">{skin.badge}</span> : null}
    </span>
  )
}
