import { Button } from '@/components/ui/Button'
import { Badge, Card } from '@/components/ui/Primitives'
import { cn } from '@/lib/cn'
import {
  DEFAULT_HONOR_REWARD_CONFIG,
  PET_EGGS,
  PET_RARITY_META,
  PET_SKINS,
  getFrameDef,
  getPetEggDef,
  getPetSkinDef,
  type HonorPeriod,
  type HonorRewardConfig,
  type HonorScope,
  type PetEggId,
  type PetRarity,
  type PetSkinId,
  type RewardTierConfig,
} from '@toeic/shared'
import { AlertTriangle, ChevronDown, Coins, Crown, Egg, RotateCcw, Save, Sparkles, Trophy, Undo2 } from 'lucide-react'
import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { FramedAvatar } from './AvatarFrame'
import {
  MAX_HONOR_REWARD_POINTS,
  clampRewardPoints,
  formatPeriodPointsSummary,
  hasNonDecreasingPointIssue,
  isHonorConfigEqual,
  isHonorScopeConfigEqual,
} from './honor-reward-config.utils'

type TierPatch = Partial<{ points: number; petSkinId: PetSkinId; petEggId: PetEggId | null }>

type HonorRewardConfigSectionProps = {
  config: HonorRewardConfig
  savedConfig: HonorRewardConfig
  isSaving: boolean
  onChangeTier: (scope: HonorScope, period: HonorPeriod, place: 1 | 2 | 3, patch: TierPatch) => void
  onResetToSaved: () => void
  onResetToDefault: () => void
  onSave: () => void
}

const SCOPE_META: Record<
  HonorScope,
  {
    title: string
    requirementBadge: string
    description: string
  }
> = {
  class: {
    title: 'Thưởng Trong Lớp',
    requirementBadge: 'Sàn > 0 EXP',
    description: 'Áp dụng cho Top 3 từng lớp học có học viên đạt EXP trong kỳ.',
  },
  center: {
    title: 'Thưởng Toàn Trung Tâm',
    requirementBadge: 'Tuần ≥50 • Tháng ≥200 • Năm ≥1.000 EXP',
    description: 'Áp dụng cho Top 3 toàn trung tâm đạt đủ ngưỡng EXP tối thiểu.',
  },
}

const PERIOD_META: Record<
  HonorPeriod,
  {
    title: string
    durationLabel: string
    shortDuration: string
  }
> = {
  week: {
    title: 'Chu kỳ Tuần',
    durationLabel: 'Khung & Skin: 7 ngày',
    shortDuration: '7 ngày',
  },
  month: {
    title: 'Chu kỳ Tháng',
    durationLabel: 'Khung & Skin: Vĩnh viễn',
    shortDuration: 'Vĩnh viễn',
  },
  year: {
    title: 'Chu kỳ Năm',
    durationLabel: 'Khung & Skin: Vĩnh viễn',
    shortDuration: 'Vĩnh viễn',
  },
}

const RARITY_PILL_CLASSES: Record<PetRarity, string> = {
  COMMON: 'border-gold/40 bg-paper-2 text-ink-soft',
  RARE: 'border-gold-deep/25 bg-teal-soft text-gold-deep',
  EPIC: 'border-crimson/25 bg-crimson-soft text-crimson',
  LEGENDARY: 'border-warn/35 bg-warn-soft text-warn',
}

const PLACE_BADGE_CLASSES: Record<1 | 2 | 3, string> = {
  1: 'border-warn/40 bg-warn-soft text-warn',
  2: 'border-gold-deep/25 bg-teal-soft text-gold-deep',
  3: 'border-olive/25 bg-success-soft text-olive',
}

const SCOPES: readonly HonorScope[] = ['class', 'center']
const PERIODS: readonly HonorPeriod[] = ['week', 'month', 'year']

/**
 * Desktop-friendly Top 3 honor reward configurator with 2-scope tab switcher,
 * 3-column period layout, live dirty tracking, and clear Pet/Frame previews.
 */
export function HonorRewardConfigSection({
  config,
  savedConfig,
  isSaving,
  onChangeTier,
  onResetToSaved,
  onResetToDefault,
  onSave,
}: HonorRewardConfigSectionProps) {
  const [activeScope, setActiveScope] = useState<HonorScope>('class')
  const baseId = useId()
  const tabRefs = useRef<Record<HonorScope, HTMLButtonElement | null>>({
    class: null,
    center: null,
  })

  const classDirty = !isHonorScopeConfigEqual(config.class, savedConfig.class)
  const centerDirty = !isHonorScopeConfigEqual(config.center, savedConfig.center)
  const isDirty = classDirty || centerDirty
  const isAlreadyDefault = isHonorConfigEqual(config, DEFAULT_HONOR_REWARD_CONFIG)

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, currentScope: HonorScope) {
    const idx = SCOPES.indexOf(currentScope)
    let nextScope: HonorScope | null = null
    if (event.key === 'ArrowRight') nextScope = SCOPES[(idx + 1) % SCOPES.length]!
    else if (event.key === 'ArrowLeft') nextScope = SCOPES[(idx - 1 + SCOPES.length) % SCOPES.length]!
    else if (event.key === 'Home') nextScope = SCOPES[0]!
    else if (event.key === 'End') nextScope = SCOPES[SCOPES.length - 1]!

    if (!nextScope) return
    event.preventDefault()
    setActiveScope(nextScope)
    tabRefs.current[nextScope]?.focus()
  }

  const activeScopeMeta = SCOPE_META[activeScope]

  return (
    <section className="space-y-4">
      <Card className="p-5 sm:p-6">
        {/* Header & Action Toolbar */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-gold/25 pb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="serif text-2xl text-ink">Cấu hình mức điểm thưởng Top 3</h2>
              {isDirty ? (
                <Badge tone="warn">Chưa lưu thay đổi</Badge>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-ink-soft">
              Thay đổi áp dụng cho các kỳ chốt tự động và chốt sớm kế tiếp. Chọn phạm vi để chỉnh chi tiết từng chu kỳ.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="paper"
              className="px-3.5 py-2 text-xs"
              disabled={isSaving || isAlreadyDefault}
              onClick={onResetToDefault}
              title="Khôi phục bộ giá trị mặc định của hệ thống"
            >
              <RotateCcw className="size-3.5" /> Mặc định
            </Button>
            {isDirty ? (
              <Button
                type="button"
                variant="ghost"
                className="px-3.5 py-2 text-xs"
                disabled={isSaving}
                onClick={onResetToSaved}
              >
                <Undo2 className="size-3.5" /> Hoàn tác
              </Button>
            ) : null}
            <Button
              type="button"
              variant="gold"
              loading={isSaving}
              onClick={onSave}
            >
              {isSaving ? null : <Save className="size-4" />}
              {isSaving ? 'Đang lưu…' : 'Lưu cấu hình thưởng'}
            </Button>
          </div>
        </div>

        {/* 2-Card Scope Switcher */}
        <div
          role="tablist"
          aria-label="Phạm vi cấu hình thưởng xếp hạng"
          className="mt-5 grid gap-3 md:grid-cols-2"
        >
          {SCOPES.map((scope) => {
            const meta = SCOPE_META[scope]
            const selected = activeScope === scope
            const scopeDirty = scope === 'class' ? classDirty : centerDirty
            const tabId = `${baseId}-tab-${scope}`
            const panelId = `${baseId}-panel-${scope}`
            const ScopeIcon = scope === 'center' ? Crown : Trophy

            return (
              <button
                key={scope}
                ref={(el) => {
                  tabRefs.current[scope] = el
                }}
                id={tabId}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={panelId}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActiveScope(scope)}
                onKeyDown={(e) => handleTabKeyDown(e, scope)}
                className={cn(
                  'group flex flex-col justify-between gap-3 rounded-2xl border p-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                  selected
                    ? 'border-button bg-teal-soft/55 shadow-xs ring-1 ring-button/20'
                    : 'border-gold/30 bg-paper hover:border-gold-deep/40 hover:bg-paper-2/60',
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={cn(
                        'grid size-9 shrink-0 place-items-center rounded-xl border',
                        selected
                          ? 'border-button/30 bg-button text-button-ink'
                          : 'border-gold/35 bg-cream text-gold-deep',
                      )}
                    >
                      <ScopeIcon className="size-4.5" />
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="serif text-lg font-semibold text-ink">{meta.title}</span>
                        {scopeDirty ? (
                          <span className="rounded-full border border-warn/35 bg-warn-soft px-2 py-0.5 text-[11px] font-bold text-warn">
                            Đã sửa
                          </span>
                        ) : null}
                      </div>
                      <p className="text-xs text-ink-soft">{meta.description}</p>
                    </div>
                  </div>
                  <Badge tone={scope === 'center' ? 'warn' : 'teal'} className="shrink-0">
                    {meta.requirementBadge}
                  </Badge>
                </div>

                {/* Quick 3-period summary pills */}
                <div className="grid grid-cols-3 gap-2">
                  {PERIODS.map((p) => (
                    <div
                      key={p}
                      className={cn(
                        'rounded-xl border px-2.5 py-1.5',
                        selected ? 'border-gold/35 bg-cream/90' : 'border-gold/25 bg-cream/70',
                      )}
                    >
                      <p className="text-[11px] font-semibold tracking-wide text-ink-soft uppercase">
                        {p === 'week' ? 'Tuần' : p === 'month' ? 'Tháng' : 'Năm'}
                      </p>
                      <p className="mt-0.5 truncate text-xs font-bold text-ink tabular-nums">
                        {formatPeriodPointsSummary(config[scope][p])}
                      </p>
                    </div>
                  ))}
                </div>
              </button>
            )
          })}
        </div>

        {/* Active Scope Tab Panel: Full-Width 3-Column Period Grid */}
        <div
          id={`${baseId}-panel-${activeScope}`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${activeScope}`}
          className="mt-5"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-ink-soft">
              Đang chỉnh: <span className="font-bold text-ink">{activeScopeMeta.title}</span> ({activeScopeMeta.requirementBadge})
            </p>
            <p className="text-xs text-ink-soft">
              Nhập điểm thưởng từ 0 đến {MAX_HONOR_REWARD_POINTS.toLocaleString('vi-VN')} điểm
            </p>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            {PERIODS.map((period) => {
              const pMeta = PERIOD_META[period]
              const tiers = config[activeScope][period]
              const orderWarning = hasNonDecreasingPointIssue(tiers)

              return (
                <div
                  key={period}
                  className="flex flex-col rounded-2xl border border-gold/30 bg-paper p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gold/25 pb-3">
                    <h3 className="text-sm font-bold tracking-wide text-ink uppercase">
                      {pMeta.title}
                    </h3>
                    <span className="rounded-full border border-gold/35 bg-cream px-2.5 py-0.5 text-xs font-medium text-ink-soft">
                      {pMeta.durationLabel}
                    </span>
                  </div>

                  <div className="mt-3 grid gap-3 md:grid-cols-3 lg:grid-cols-1">
                    {tiers.map((tier) => (
                      <TierConfigCard
                        key={tier.place}
                        scope={activeScope}
                        period={period}
                        shortDuration={pMeta.shortDuration}
                        tier={tier}
                        onChange={(patch) => onChangeTier(activeScope, period, tier.place, patch)}
                      />
                    ))}
                  </div>

                  {orderWarning ? (
                    <div
                      role="note"
                      className="mt-3 flex items-start gap-2 rounded-xl border border-warn/35 bg-warn-soft px-3 py-2 text-xs text-warn"
                    >
                      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                      <span>Lưu ý: Điểm của hạng thấp đang lớn hơn hạng cao hơn trong chu kỳ này.</span>
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
        </div>
      </Card>
    </section>
  )
}

function TierConfigCard({
  scope,
  period,
  shortDuration,
  tier,
  onChange,
}: {
  scope: HonorScope
  period: HonorPeriod
  shortDuration: string
  tier: RewardTierConfig
  onChange: (patch: TierPatch) => void
}) {
  const frame = getFrameDef(tier.frameId)
  const skinId = tier.petSkinId ?? 'none'
  const skin = getPetSkinDef(skinId)
  const egg = tier.petEggId ? getPetEggDef(tier.petEggId) : undefined

  return (
    <div className="space-y-3 rounded-xl border border-gold/25 bg-cream p-3.5 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
      {/* Header Row: Frame Avatar + Rank Pill + Frame Name */}
      <div className="flex items-center gap-3">
        <FramedAvatar size={40} frameId={tier.frameId} name={`#${tier.place}`} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={cn(
                'inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-bold',
                PLACE_BADGE_CLASSES[tier.place],
              )}
            >
              TOP {tier.place}
            </span>
            <span className="rounded-full border border-gold/30 bg-paper px-2 py-0.5 text-xs font-medium text-ink-soft">
              {shortDuration}
            </span>
          </div>
          <p className="mt-1 truncate text-sm font-semibold text-ink" title={frame.name}>
            {frame.name}
          </p>
        </div>
      </div>

      {/* Row 1: Points Input */}
      <div className="flex items-center justify-between gap-2 rounded-xl border border-gold/25 bg-paper/70 px-3 py-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-soft">
          <Coins className="size-3.5 text-warn" /> Điểm thưởng
        </span>
        <div className="inline-flex items-center gap-1.5">
          <span className="text-xs font-bold text-olive">+</span>
          <input
            type="number"
            aria-label={`Điểm thưởng Top ${tier.place} ${scope} ${period}`}
            min={0}
            max={MAX_HONOR_REWARD_POINTS}
            step={10}
            value={tier.points}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => onChange({ points: clampRewardPoints(e.target.value) })}
            className="h-9 w-24 rounded-lg border border-gold/45 bg-cream px-2.5 text-right text-sm font-bold text-ink tabular-nums outline-none transition focus:border-button focus:ring-2 focus:ring-button/30"
          />
          <span className="text-xs font-medium text-ink-soft">điểm</span>
        </div>
      </div>

      {/* Row 2: Pet Skin Select (Full Width) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-soft">
            <Sparkles className="size-3.5 text-gold-deep" /> Skin Pet
          </span>
          <span
            className={cn(
              'rounded-full border px-2 py-0.5 text-xs font-medium',
              skinId === 'none'
                ? 'border-gold/30 bg-paper text-ink-soft'
                : 'border-warn/35 bg-warn-soft text-warn',
            )}
          >
            {skinId === 'none' ? 'Không tặng' : `${skin.badge ?? '✦'} Độc quyền`}
          </span>
        </div>
        <div className="relative">
          <select
            aria-label={`Skin Pet Top ${tier.place} ${scope} ${period}`}
            value={skinId}
            onChange={(e) => onChange({ petSkinId: e.target.value as PetSkinId })}
            className="h-10 w-full appearance-none rounded-xl border border-gold/35 bg-cream py-1.5 pr-9 pl-3 text-xs font-medium text-ink outline-none transition focus:border-button focus:ring-2 focus:ring-button/30"
          >
            {PET_SKINS.map((sk) => (
              <option key={sk.id} value={sk.id} className="bg-cream text-ink">
                {sk.id === 'none' ? 'Không tặng Skin' : `${sk.badge ? `${sk.badge} ` : ''}${sk.name}`}
              </option>
            ))}
          </select>
          <ChevronDown
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-soft"
          />
        </div>
      </div>

      {/* Row 3: Pet Egg Select (Full Width) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-soft">
            <Egg className="size-3.5 text-olive" /> Trứng Pet
          </span>
          {egg ? (
            <span
              className={cn(
                'rounded-full border px-2 py-0.5 text-xs font-semibold',
                RARITY_PILL_CLASSES[egg.rarity],
              )}
            >
              {PET_RARITY_META[egg.rarity].label} · {egg.hatchRequiredPoints}đ ấp
            </span>
          ) : (
            <span className="rounded-full border border-gold/30 bg-paper px-2 py-0.5 text-xs font-medium text-ink-soft">
              Không tặng
            </span>
          )}
        </div>
        <div className="relative">
          <select
            aria-label={`Trứng Pet Top ${tier.place} ${scope} ${period}`}
            value={tier.petEggId ?? ''}
            onChange={(e) =>
              onChange({
                petEggId: e.target.value ? (e.target.value as PetEggId) : null,
              })
            }
            className="h-10 w-full appearance-none rounded-xl border border-gold/35 bg-cream py-1.5 pr-9 pl-3 text-xs font-medium text-ink outline-none transition focus:border-button focus:ring-2 focus:ring-button/30"
          >
            <option value="" className="bg-cream text-ink">
              Không tặng Trứng
            </option>
            {PET_EGGS.map((eggDef) => (
              <option key={eggDef.id} value={eggDef.id} className="bg-cream text-ink">
                {eggDef.name} ({PET_RARITY_META[eggDef.rarity].label})
              </option>
            ))}
          </select>
          <ChevronDown
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-soft"
          />
        </div>
      </div>
    </div>
  )
}
