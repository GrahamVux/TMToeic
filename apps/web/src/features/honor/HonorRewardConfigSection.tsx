import { Button } from '@/components/ui/Button'
import { Badge, Card } from '@/components/ui/Primitives'
import { PetItemIcon } from '@/features/pets/PetItemIcon'
import { cn } from '@/lib/cn'
import {
  DEFAULT_HONOR_REWARD_CONFIG,
  DEFAULT_PET_HONOR_REWARD_CONFIG,
  PET_EGGS,
  PET_INVENTORY_ITEM_IDS,
  PET_RARITY_META,
  PET_SKINS,
  getFrameDef,
  getPetItemLabel,
  type HonorPeriod,
  type HonorRewardConfig,
  type HonorScope,
  type PetEggId,
  type PetHonorPeriod,
  type PetHonorRewardConfig,
  type PetHonorRewardTier,
  type PetInventoryItemId,
  type PetSkinId,
  type RewardTierConfig,
} from '@toeic/shared'
import { AlertTriangle, ChevronDown, RotateCcw, Save, Undo2 } from 'lucide-react'
import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { FramedAvatar } from './AvatarFrame'
import {
  MAX_HONOR_REWARD_POINTS,
  MAX_PET_REWARD_ITEM_QTY,
  clampPetItemQty,
  clampRewardPoints,
  formatPeriodPointsSummary,
  formatPetPeriodPointsSummary,
  hasNonDecreasingPointIssue,
  hasPetNonDecreasingPointIssue,
  isHonorPeriodConfigEqual,
  isHonorScopeConfigEqual,
  isPetConfigEqual,
  isPetPeriodConfigEqual,
  isPetScopeConfigEqual,
} from './honor-reward-config.utils'

type TierPatch = Partial<{ points: number; petSkinId: PetSkinId; petEggId: PetEggId | null }>
type PetTierPatch = Partial<{ points: number; itemId: PetInventoryItemId | null; itemQty: number }>

type HonorRewardConfigSectionProps = {
  config: HonorRewardConfig
  savedConfig: HonorRewardConfig
  isSaving: boolean
  hasOtherUnsavedChanges?: boolean
  canSave?: boolean
  onChangeTier: (scope: HonorScope, period: HonorPeriod, place: 1 | 2 | 3, patch: TierPatch) => void
  onResetToSaved: () => void
  onResetToDefault: () => void
  onSave: () => void
}

type PetRewardConfigSectionProps = {
  config: PetHonorRewardConfig
  savedConfig: PetHonorRewardConfig
  isSaving: boolean
  hasOtherUnsavedChanges?: boolean
  canSave?: boolean
  onChangeTier: (scope: HonorScope, period: PetHonorPeriod, place: 1 | 2 | 3, patch: PetTierPatch) => void
  onResetToSaved: () => void
  onResetToDefault: () => void
  onSave: () => void
}

const SCOPE_LABELS: Record<HonorScope, string> = {
  class: 'Trong Lớp',
  center: 'Toàn Trung Tâm',
}

const STUDY_SCOPE_REQUIREMENTS: Record<HonorScope, string> = {
  class: 'Sàn > 0 EXP · Áp dụng cho Top 3 từng lớp có học viên đạt EXP.',
  center: 'Sàn: Tuần ≥50 · Tháng ≥200 · Năm ≥1.000 EXP.',
}

const PET_SCOPE_REQUIREMENTS: Record<HonorScope, string> = {
  class: 'Áp dụng cho Top 3 từng lớp (Pet mạnh nhất & Nhà sưu tập).',
  center: 'Áp dụng cho Top 3 Toàn Trung Tâm (Pet mạnh nhất & Nhà sưu tập).',
}

const PERIOD_META: Record<HonorPeriod, { title: string; durationLabel: string }> = {
  week: { title: 'Chu kỳ Tuần', durationLabel: 'Khung & Skin: 7 ngày' },
  month: { title: 'Chu kỳ Tháng', durationLabel: 'Khung & Skin: Vĩnh viễn' },
  year: { title: 'Chu kỳ Năm', durationLabel: 'Khung & Skin: Vĩnh viễn' },
}

const PET_PERIOD_LABELS: Record<PetHonorPeriod, string> = {
  week: 'Chu kỳ Tuần',
  month: 'Chu kỳ Tháng',
}

const PLACE_BADGE_CLASSES: Record<1 | 2 | 3, string> = {
  1: 'border-warn/40 bg-warn-soft text-warn',
  2: 'border-gold-deep/25 bg-teal-soft text-gold-deep',
  3: 'border-olive/25 bg-success-soft text-olive',
}

const SCOPES: readonly HonorScope[] = ['class', 'center']
const PERIODS: readonly HonorPeriod[] = ['week', 'month', 'year']
const PET_PERIODS: readonly PetHonorPeriod[] = ['week', 'month']

const CONTROL_INPUT_CLASS =
  'h-10 w-full rounded-xl border border-ink/15 bg-cream px-3 text-sm font-bold text-ink tabular-nums outline-none transition focus:border-button focus:ring-2 focus:ring-button/30 disabled:cursor-not-allowed disabled:opacity-50'

const CONTROL_SELECT_CLASS =
  'h-10 w-full appearance-none rounded-xl border border-ink/15 bg-cream py-1.5 pr-9 pl-3 text-xs font-medium text-ink outline-none transition focus:border-button focus:ring-2 focus:ring-button/30'

function ScopeSegmentedSwitcher({
  baseId,
  activeScope,
  dirtyByScope,
  requirementText,
  ariaLabel,
  onSelectScope,
}: {
  baseId: string
  activeScope: HonorScope
  dirtyByScope: Record<HonorScope, boolean>
  requirementText: string
  ariaLabel: string
  onSelectScope: (scope: HonorScope) => void
}) {
  const tabRefs = useRef<Record<HonorScope, HTMLButtonElement | null>>({
    class: null,
    center: null,
  })

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, currentScope: HonorScope) {
    const idx = SCOPES.indexOf(currentScope)
    let nextScope: HonorScope | null = null
    if (event.key === 'ArrowRight') nextScope = SCOPES[(idx + 1) % SCOPES.length]!
    else if (event.key === 'ArrowLeft') nextScope = SCOPES[(idx - 1 + SCOPES.length) % SCOPES.length]!
    else if (event.key === 'Home') nextScope = SCOPES[0]!
    else if (event.key === 'End') nextScope = SCOPES[SCOPES.length - 1]!

    if (!nextScope) return
    event.preventDefault()
    onSelectScope(nextScope)
    tabRefs.current[nextScope]?.focus()
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div
        role="tablist"
        aria-label={ariaLabel}
        className="inline-flex flex-wrap items-center rounded-full bg-paper-2 p-1"
      >
        {SCOPES.map((scope) => {
          const selected = activeScope === scope
          return (
            <button
              key={scope}
              ref={(el) => {
                tabRefs.current[scope] = el
              }}
              id={`${baseId}-tab-${scope}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`${baseId}-panel-${scope}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onSelectScope(scope)}
              onKeyDown={(e) => handleTabKeyDown(e, scope)}
              className={cn(
                'inline-flex h-8 items-center gap-2 rounded-full px-3.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                selected ? 'bg-cream text-ink shadow-xs' : 'text-ink-soft hover:text-ink',
              )}
            >
              {SCOPE_LABELS[scope]}
              {dirtyByScope[scope] ? (
                <span className="size-2 rounded-full bg-warn" aria-label="Có thay đổi chưa lưu" />
              ) : null}
            </button>
          )
        })}
      </div>
      <p className="text-xs text-ink-soft">{requirementText}</p>
    </div>
  )
}

/**
 * Operate-mode Top 3 study honor reward configurator with segmented scope switcher
 * and single-open cycle accordion (collapsed by default) using flat 3-row tables.
 */
export function HonorRewardConfigSection({
  config,
  savedConfig,
  isSaving,
  hasOtherUnsavedChanges = false,
  canSave,
  onChangeTier,
  onResetToSaved,
  onResetToDefault,
  onSave,
}: HonorRewardConfigSectionProps) {
  const [activeScope, setActiveScope] = useState<HonorScope>('class')
  const [openPeriod, setOpenPeriod] = useState<HonorPeriod | null>(null)
  const baseId = useId()

  const classDirty = !isHonorScopeConfigEqual(config.class, savedConfig.class)
  const centerDirty = !isHonorScopeConfigEqual(config.center, savedConfig.center)
  const isDirty = classDirty || centerDirty
  const isAlreadyDefault =
    isHonorScopeConfigEqual(config.class, DEFAULT_HONOR_REWARD_CONFIG.class) &&
    isHonorScopeConfigEqual(config.center, DEFAULT_HONOR_REWARD_CONFIG.center)
  const saveEnabled = canSave ?? isDirty

  function selectScope(next: HonorScope) {
    setActiveScope(next)
    setOpenPeriod(null)
  }

  return (
    <Card className="space-y-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-ink/10 pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="serif text-2xl text-ink">Cấu hình giải Top 3 Học tập</h2>
            {isDirty ? <Badge tone="warn">Chưa lưu</Badge> : null}
          </div>
          <p className="mt-1 text-xs text-ink-soft">
            {hasOtherUnsavedChanges && !isDirty
              ? 'Đang có thay đổi chưa lưu ở mục Giải BXH Pet.'
              : 'Chọn một chu kỳ bên dưới để mở và chỉnh phần thưởng Top 1–3.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="paper"
            className="h-10 px-4 py-0 text-xs"
            disabled={isSaving || isAlreadyDefault}
            onClick={onResetToDefault}
            title="Khôi phục bộ giá trị mặc định cho BXH Học tập"
          >
            <RotateCcw className="size-3.5" /> Mặc định
          </Button>
          {isDirty ? (
            <Button
              type="button"
              variant="ghost"
              className="h-10 px-4 py-0 text-xs"
              disabled={isSaving}
              onClick={onResetToSaved}
            >
              <Undo2 className="size-3.5" /> Hoàn tác
            </Button>
          ) : null}
          <Button
            type="button"
            variant="gold"
            className="h-10 px-4 py-0 text-xs"
            loading={isSaving}
            disabled={!saveEnabled}
            onClick={onSave}
          >
            {isSaving ? null : <Save className="size-3.5" />}
            {isSaving ? 'Đang lưu…' : 'Lưu cấu hình'}
          </Button>
        </div>
      </div>

      <ScopeSegmentedSwitcher
        baseId={baseId}
        activeScope={activeScope}
        dirtyByScope={{ class: classDirty, center: centerDirty }}
        requirementText={STUDY_SCOPE_REQUIREMENTS[activeScope]}
        ariaLabel="Phạm vi cấu hình thưởng học tập"
        onSelectScope={selectScope}
      />

      <div
        id={`${baseId}-panel-${activeScope}`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${activeScope}`}
        className="divide-y divide-ink/10 overflow-hidden rounded-2xl border border-ink/12 bg-cream"
      >
        {PERIODS.map((period) => {
          const pMeta = PERIOD_META[period]
          const tiers = config[activeScope][period]
          const savedTiers = savedConfig[activeScope][period]
          const isOpen = openPeriod === period
          const periodDirty = !isHonorPeriodConfigEqual(tiers, savedTiers)
          const orderWarning = hasNonDecreasingPointIssue(tiers)
          const panelId = `${baseId}-${activeScope}-${period}-body`

          return (
            <div key={period}>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpenPeriod((prev) => (prev === period ? null : period))}
                className={cn(
                  'flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-paper/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-button/50',
                  isOpen && 'bg-paper/60',
                )}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-ink">{pMeta.title}</span>
                    {periodDirty ? <Badge tone="warn">Đã sửa</Badge> : null}
                    {orderWarning ? (
                      <span
                        role="img"
                        aria-label="Thứ tự điểm chưa giảm dần"
                        title="Điểm hạng thấp đang lớn hơn hạng cao"
                        className="inline-flex text-warn"
                      >
                        <AlertTriangle className="size-4" aria-hidden="true" />
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-xs text-ink-soft">{pMeta.durationLabel}</p>
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold text-ink tabular-nums">
                    {formatPeriodPointsSummary(tiers)}
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className={cn('size-4 shrink-0 text-ink-soft transition-transform duration-200', isOpen && 'rotate-180')}
                  />
                </div>
              </button>

              {isOpen ? (
                <div id={panelId} className="border-t border-ink/10 bg-paper/45">
                  <div className="hidden border-b border-ink/10 px-4 py-2.5 text-xs font-semibold text-ink-soft md:grid md:grid-cols-[200px_140px_1fr_1fr] md:gap-3">
                    <span>Hạng &amp; Khung</span>
                    <span>Điểm thưởng</span>
                    <span>Skin Pet</span>
                    <span>Trứng Pet</span>
                  </div>

                  <div className="divide-y divide-ink/10">
                    {tiers.map((tier) => (
                      <StudyTierRow
                        key={tier.place}
                        scope={activeScope}
                        period={period}
                        tier={tier}
                        onChange={(patch) => onChangeTier(activeScope, period, tier.place, patch)}
                      />
                    ))}
                  </div>

                  {orderWarning ? (
                    <div
                      role="note"
                      className="flex items-start gap-2 border-t border-warn/25 bg-warn-soft px-4 py-2.5 text-xs text-warn"
                    >
                      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                      <span>Lưu ý: Điểm của hạng thấp đang lớn hơn hạng cao hơn trong chu kỳ này.</span>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          )
        })}
      </div>
    </Card>
  )
}

function StudyTierRow({
  scope,
  period,
  tier,
  onChange,
}: {
  scope: HonorScope
  period: HonorPeriod
  tier: RewardTierConfig
  onChange: (patch: TierPatch) => void
}) {
  const frame = getFrameDef(tier.frameId)
  const skinId = tier.petSkinId ?? 'none'

  return (
    <div className="grid grid-cols-1 gap-3 px-4 py-3 md:grid-cols-[200px_140px_1fr_1fr] md:items-center">
      <div className="flex min-w-0 items-center gap-2.5">
        <FramedAvatar size={34} frameId={tier.frameId} name={`#${tier.place}`} />
        <div className="min-w-0">
          <span
            className={cn(
              'inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-bold',
              PLACE_BADGE_CLASSES[tier.place],
            )}
          >
            Top {tier.place}
          </span>
          <p className="mt-0.5 truncate text-xs font-semibold text-ink" title={frame.name}>
            {frame.name}
          </p>
        </div>
      </div>

      <div>
        <span className="mb-1 block text-xs font-medium text-ink-soft md:hidden">Điểm thưởng</span>
        <input
          type="number"
          aria-label={`Điểm thưởng Top ${tier.place} ${scope} ${period}`}
          min={0}
          max={MAX_HONOR_REWARD_POINTS}
          step={10}
          value={tier.points}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => onChange({ points: clampRewardPoints(e.target.value) })}
          className={cn(CONTROL_INPUT_CLASS, 'text-right')}
        />
      </div>

      <div>
        <span className="mb-1 block text-xs font-medium text-ink-soft md:hidden">Skin Pet</span>
        <div className="relative">
          <select
            aria-label={`Skin Pet Top ${tier.place} ${scope} ${period}`}
            value={skinId}
            onChange={(e) => onChange({ petSkinId: e.target.value as PetSkinId })}
            className={CONTROL_SELECT_CLASS}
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

      <div>
        <span className="mb-1 block text-xs font-medium text-ink-soft md:hidden">Trứng Pet</span>
        <div className="relative">
          <select
            aria-label={`Trứng Pet Top ${tier.place} ${scope} ${period}`}
            value={tier.petEggId ?? ''}
            onChange={(e) =>
              onChange({
                petEggId: e.target.value ? (e.target.value as PetEggId) : null,
              })
            }
            className={CONTROL_SELECT_CLASS}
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

/**
 * Operate-mode Top 3 pet honor reward configurator matching HonorRewardConfigSection:
 * segmented scope switcher and single-open cycle accordion with flat 3-row tables.
 */
export function PetRewardConfigSection({
  config,
  savedConfig,
  isSaving,
  hasOtherUnsavedChanges = false,
  canSave,
  onChangeTier,
  onResetToSaved,
  onResetToDefault,
  onSave,
}: PetRewardConfigSectionProps) {
  const [activeScope, setActiveScope] = useState<HonorScope>('class')
  const [openPeriod, setOpenPeriod] = useState<PetHonorPeriod | null>(null)
  const baseId = useId()

  const classDirty = !isPetScopeConfigEqual(config.class, savedConfig.class)
  const centerDirty = !isPetScopeConfigEqual(config.center, savedConfig.center)
  const isDirty = classDirty || centerDirty
  const isAlreadyDefault = isPetConfigEqual(config, DEFAULT_PET_HONOR_REWARD_CONFIG)
  const saveEnabled = canSave ?? isDirty

  function selectScope(next: HonorScope) {
    setActiveScope(next)
    setOpenPeriod(null)
  }

  return (
    <Card className="space-y-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-ink/10 pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="serif text-2xl text-ink">Cấu hình giải Top 3 BXH Pet</h2>
            {isDirty ? <Badge tone="warn">Chưa lưu</Badge> : null}
          </div>
          <p className="mt-1 text-xs text-ink-soft">
            {hasOtherUnsavedChanges && !isDirty
              ? 'Đang có thay đổi chưa lưu ở mục Giải BXH Học tập.'
              : 'Chọn một chu kỳ bên dưới để mở và chỉnh điểm thưởng & vật phẩm Pet Top 1–3.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="paper"
            className="h-10 px-4 py-0 text-xs"
            disabled={isSaving || isAlreadyDefault}
            onClick={onResetToDefault}
            title="Khôi phục bộ giá trị mặc định cho BXH Pet"
          >
            <RotateCcw className="size-3.5" /> Mặc định
          </Button>
          {isDirty ? (
            <Button
              type="button"
              variant="ghost"
              className="h-10 px-4 py-0 text-xs"
              disabled={isSaving}
              onClick={onResetToSaved}
            >
              <Undo2 className="size-3.5" /> Hoàn tác
            </Button>
          ) : null}
          <Button
            type="button"
            variant="gold"
            className="h-10 px-4 py-0 text-xs"
            loading={isSaving}
            disabled={!saveEnabled}
            onClick={onSave}
          >
            {isSaving ? null : <Save className="size-3.5" />}
            {isSaving ? 'Đang lưu…' : 'Lưu cấu hình'}
          </Button>
        </div>
      </div>

      <ScopeSegmentedSwitcher
        baseId={baseId}
        activeScope={activeScope}
        dirtyByScope={{ class: classDirty, center: centerDirty }}
        requirementText={PET_SCOPE_REQUIREMENTS[activeScope]}
        ariaLabel="Phạm vi cấu hình thưởng Pet"
        onSelectScope={selectScope}
      />

      <div
        id={`${baseId}-panel-${activeScope}`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${activeScope}`}
        className="divide-y divide-ink/10 overflow-hidden rounded-2xl border border-ink/12 bg-cream"
      >
        {PET_PERIODS.map((period) => {
          const tiers = config[activeScope][period]
          const savedTiers = savedConfig[activeScope][period]
          const isOpen = openPeriod === period
          const periodDirty = !isPetPeriodConfigEqual(tiers, savedTiers)
          const orderWarning = hasPetNonDecreasingPointIssue(tiers)
          const attachedCount = tiers.filter((t) => Boolean(t.itemId) && t.itemQty > 0).length
          const panelId = `${baseId}-${activeScope}-${period}-body`

          return (
            <div key={period}>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpenPeriod((prev) => (prev === period ? null : period))}
                className={cn(
                  'flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-paper/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-button/50',
                  isOpen && 'bg-paper/60',
                )}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-ink">{PET_PERIOD_LABELS[period]}</span>
                    {periodDirty ? <Badge tone="warn">Đã sửa</Badge> : null}
                    {orderWarning ? (
                      <span
                        role="img"
                        aria-label="Thứ tự điểm chưa giảm dần"
                        title="Điểm hạng thấp đang lớn hơn hạng cao"
                        className="inline-flex text-warn"
                      >
                        <AlertTriangle className="size-4" aria-hidden="true" />
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-xs text-ink-soft tabular-nums">
                    {attachedCount}/3 hạng kèm vật phẩm
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold text-ink tabular-nums">
                    {formatPetPeriodPointsSummary(tiers)}
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className={cn('size-4 shrink-0 text-ink-soft transition-transform duration-200', isOpen && 'rotate-180')}
                  />
                </div>
              </button>

              {isOpen ? (
                <div id={panelId} className="border-t border-ink/10 bg-paper/45">
                  <div className="hidden border-b border-ink/10 px-4 py-2.5 text-xs font-semibold text-ink-soft md:grid md:grid-cols-[96px_140px_1fr_96px] md:gap-3">
                    <span>Hạng</span>
                    <span>Điểm thưởng</span>
                    <span>Vật phẩm Pet</span>
                    <span>Số lượng</span>
                  </div>

                  <div className="divide-y divide-ink/10">
                    {tiers.map((tier) => (
                      <PetTierRow
                        key={tier.place}
                        scope={activeScope}
                        period={period}
                        tier={tier}
                        onChange={(patch) => onChangeTier(activeScope, period, tier.place, patch)}
                      />
                    ))}
                  </div>

                  {orderWarning ? (
                    <div
                      role="note"
                      className="flex items-start gap-2 border-t border-warn/25 bg-warn-soft px-4 py-2.5 text-xs text-warn"
                    >
                      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                      <span>Lưu ý: Điểm của hạng thấp đang lớn hơn hạng cao hơn trong chu kỳ này.</span>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          )
        })}
      </div>
    </Card>
  )
}

function PetTierRow({
  scope,
  period,
  tier,
  onChange,
}: {
  scope: HonorScope
  period: PetHonorPeriod
  tier: PetHonorRewardTier
  onChange: (patch: PetTierPatch) => void
}) {
  return (
    <div className="grid grid-cols-1 gap-3 px-4 py-3 md:grid-cols-[96px_140px_1fr_96px] md:items-center">
      <div>
        <span
          className={cn(
            'inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-bold',
            PLACE_BADGE_CLASSES[tier.place],
          )}
        >
          Top {tier.place}
        </span>
      </div>

      <div>
        <span className="mb-1 block text-xs font-medium text-ink-soft md:hidden">Điểm thưởng</span>
        <input
          type="number"
          aria-label={`Điểm thưởng Pet ${scope} ${period} top ${tier.place}`}
          min={0}
          max={MAX_HONOR_REWARD_POINTS}
          step={10}
          value={tier.points}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => onChange({ points: clampRewardPoints(e.target.value) })}
          className={cn(CONTROL_INPUT_CLASS, 'text-right')}
        />
      </div>

      <div>
        <span className="mb-1 block text-xs font-medium text-ink-soft md:hidden">Vật phẩm Pet</span>
        <div className="flex items-center gap-2">
          {tier.itemId ? <PetItemIcon itemId={tier.itemId} size="xs" className="shrink-0" /> : null}
          <div className="relative min-w-0 flex-1">
            <select
              aria-label={`Vật phẩm Pet ${scope} ${period} top ${tier.place}`}
              value={tier.itemId ?? ''}
              onChange={(e) =>
                onChange({
                  itemId: (e.target.value || null) as PetInventoryItemId | null,
                })
              }
              className={CONTROL_SELECT_CLASS}
            >
              <option value="" className="bg-cream text-ink">
                Không kèm
              </option>
              {PET_INVENTORY_ITEM_IDS.map((id) => (
                <option key={id} value={id} className="bg-cream text-ink">
                  {getPetItemLabel(id)}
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

      <div>
        <span className="mb-1 block text-xs font-medium text-ink-soft md:hidden">Số lượng</span>
        <input
          type="number"
          aria-label={`Số lượng vật phẩm Pet ${scope} ${period} top ${tier.place}`}
          min={0}
          max={MAX_PET_REWARD_ITEM_QTY}
          disabled={!tier.itemId}
          value={tier.itemId ? tier.itemQty : 0}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => onChange({ itemQty: clampPetItemQty(e.target.value) })}
          className={cn(CONTROL_INPUT_CLASS, 'text-center')}
        />
      </div>
    </div>
  )
}
