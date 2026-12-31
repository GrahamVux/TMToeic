import { AccountAvatar } from '@/components/ui/AccountAvatar'
import { Button } from '@/components/ui/Button'
import { Badge, Card } from '@/components/ui/Primitives'
import { PetItemIcon } from '@/features/pets/PetItemIcon'
import { PetModelViewer } from '@/features/pets/PetModelViewer'
import { cn } from '@/lib/cn'
import {
  PET_SPECIES,
  effectivePetDisplayStage,
  getPetItemLabel,
  getPetSpeciesDef,
  type PetHonorBoardDto,
  type PetHonorEntryDto,
  type PetHonorPeriod,
  type PetHonorRewardTier,
  type PetLeaderboardMode,
  type HonorScope,
} from '@toeic/shared'
import { Crown, Shield, Sparkles, Trophy, Users } from 'lucide-react'
import { useState } from 'react'

function formatCountdown(endsAtIso: string): string {
  const diff = new Date(endsAtIso).getTime() - Date.now()
  if (diff <= 0) return 'Đang chốt kỳ…'
  const days = Math.floor(diff / 86_400_000)
  const hours = Math.floor((diff % 86_400_000) / 3_600_000)
  return days > 0 ? `Còn ${days} ngày ${String(hours).padStart(2, '0')} giờ` : `Còn ${Math.max(1, hours)} giờ`
}

function PetRewardChip({ tier }: { tier: PetHonorRewardTier }) {
  return (
    <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-semibold">
      {tier.points > 0 ? (
        <span className="rounded-full border border-warn/35 bg-warn-soft px-2 py-0.5 text-warn tabular-nums">
          +{tier.points.toLocaleString('vi-VN')}đ
        </span>
      ) : null}
      {tier.itemId && tier.itemQty > 0 ? (
        <span className="inline-flex items-center gap-1 rounded-full border border-gold/35 bg-paper px-2 py-0.5 text-ink">
          <PetItemIcon itemId={tier.itemId} size="xs" className="size-4" />
          ×{tier.itemQty} {getPetItemLabel(tier.itemId)}
        </span>
      ) : null}
    </div>
  )
}

export function PetHonorPodiumAndList({
  entries,
  mode,
  tiers,
  emptyText,
}: {
  entries: PetHonorEntryDto[]
  mode: PetLeaderboardMode
  tiers?: PetHonorRewardTier[]
  emptyText: string
}) {
  if (entries.length === 0) {
    return <Card className="p-8 text-center text-sm text-ink-soft">{emptyText}</Card>
  }

  const podium = [2, 1, 3] as const
  const rest = entries.filter((e) => e.place >= 4)

  return (
    <div className="space-y-5">
      <div className="grid items-end gap-4 sm:grid-cols-3">
        {podium.map((place) => {
          const entry = entries.find((e) => e.place === place) ?? null
          const tier = tiers?.find((t) => t.place === place)
          const isFirst = place === 1
          return (
            <div
              key={place}
              className={cn(
                'flex flex-col items-center rounded-2xl border p-5 text-center transition',
                isFirst
                  ? 'border-gold bg-cream shadow-[0_14px_30px_-14px_rgba(180,83,9,0.28)] sm:order-2 sm:py-6'
                  : place === 2
                    ? 'border-ink/15 bg-paper sm:order-1'
                    : 'border-gold/35 bg-paper sm:order-3',
              )}
            >
              <span
                className={cn(
                  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold',
                  isFirst ? 'bg-warn-soft text-warn' : 'bg-paper-2 text-ink-soft',
                )}
              >
                {isFirst ? <Crown className="size-3.5" /> : <Trophy className="size-3.5" />} Top {place}
              </span>

              {entry ? (
                <>
                  <div className="mt-3">
                    <PetModelViewer
                      speciesId={entry.featuredPet.speciesId}
                      stage={effectivePetDisplayStage(entry.featuredPet.stage, entry.featuredPet.displayStage)}
                      skinId={entry.featuredPet.equippedSkinId}
                      size="sm"
                      mode="2d"
                      interactive={false}
                    />
                  </div>
                  <div className="mt-3 flex items-center justify-center gap-2">
                    <AccountAvatar name={entry.name} url={entry.avatarUrl} frameId={entry.avatarFrame} className="size-7 text-[10px]" />
                    <span className="max-w-[9rem] truncate text-sm font-bold text-ink">
                      {entry.name} {entry.you ? '(Bạn)' : ''}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-ink-soft">
                    {entry.featuredPet.nickname || getPetSpeciesDef(entry.featuredPet.speciesId).stages[entry.featuredPet.stage - 1].name}
                    {' · '}Lv.{entry.featuredPet.level}
                  </p>
                  <p className="mt-2 text-xl font-bold text-gold-deep tabular-nums">
                    {entry.score.toLocaleString('vi-VN')} <span className="text-xs font-semibold text-ink-soft">điểm</span>
                  </p>
                  <p className="text-xs text-ink-soft tabular-nums">
                    {mode === 'collector'
                      ? `${entry.speciesCount}/${PET_SPECIES.length} loài`
                      : entry.className || 'Toàn Trung Tâm'}
                  </p>
                </>
              ) : (
                <p className="my-8 text-xs text-ink-soft">Chưa có hạng {place}</p>
              )}

              {tier ? <PetRewardChip tier={tier} /> : null}
            </div>
          )
        })}
      </div>

      {rest.length > 0 ? (
        <div className="divide-y divide-ink/10 overflow-hidden rounded-2xl border border-ink/12 bg-cream">
          {rest.map((row) => (
            <div
              key={row.userId}
              className={cn(
                'flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm',
                row.you && 'bg-button-soft/45',
              )}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="w-8 shrink-0 text-center font-bold text-ink-soft tabular-nums">#{row.place}</span>
                <PetModelViewer
                  speciesId={row.featuredPet.speciesId}
                  stage={effectivePetDisplayStage(row.featuredPet.stage, row.featuredPet.displayStage)}
                  skinId={row.featuredPet.equippedSkinId}
                  size="xs"
                  mode="2d"
                  interactive={false}
                />
                <div className="min-w-0">
                  <p className="truncate font-semibold text-ink">
                    {row.name} {row.you ? '(Bạn)' : ''}
                  </p>
                  <p className="truncate text-xs text-ink-soft">
                    {row.className ? `${row.className} · ` : ''}
                    {getPetSpeciesDef(row.featuredPet.speciesId).stages[row.featuredPet.stage - 1].name} Lv.{row.featuredPet.level}
                    {mode === 'collector' ? ` · ${row.speciesCount}/${PET_SPECIES.length} loài` : ''}
                  </p>
                </div>
              </div>
              <div className="shrink-0 text-right tabular-nums">
                <span className="font-bold text-gold-deep">{row.score.toLocaleString('vi-VN')}</span>
                <span className="ml-1 text-xs text-ink-soft">điểm</span>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}

export function StudentPetHonorView({ board }: { board: PetHonorBoardDto }) {
  const [scope, setScope] = useState<HonorScope>('center')
  const [mode, setMode] = useState<PetLeaderboardMode>('strongest')
  const [period, setPeriod] = useState<PetHonorPeriod>('week')

  if (!board.enabled) {
    return (
      <Card className="p-6 text-center text-sm text-ink-soft">
        Bảng vinh danh đang tạm tắt bởi quản trị viên.
      </Card>
    )
  }

  const scoped = board.boards[scope][mode]
  const tiers = board.rewardConfig[scope][period]
  const endsAt = period === 'week' ? board.weekEndsAt : board.monthEndsAt

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ink/12 bg-cream p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={scope === 'center' ? 'navy' : 'paper'}
            className="h-9 rounded-full px-3.5 text-xs"
            onClick={() => setScope('center')}
          >
            <Trophy className="size-3.5" /> Toàn Trung Tâm
          </Button>
          <Button
            type="button"
            variant={scope === 'class' ? 'navy' : 'paper'}
            className="h-9 rounded-full px-3.5 text-xs"
            onClick={() => setScope('class')}
          >
            <Users className="size-3.5" /> {board.className ?? 'Lớp của bạn'}
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={mode === 'strongest'}
            onClick={() => setMode('strongest')}
            className={cn(
              'inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition',
              mode === 'strongest' ? 'bg-button text-button-ink' : 'bg-paper-2 text-ink-soft hover:bg-button-soft',
            )}
          >
            <Shield className="size-3.5" /> Pet mạnh nhất
          </button>
          <button
            type="button"
            aria-pressed={mode === 'collector'}
            onClick={() => setMode('collector')}
            className={cn(
              'inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition',
              mode === 'collector' ? 'bg-button text-button-ink' : 'bg-paper-2 text-ink-soft hover:bg-button-soft',
            )}
          >
            <Sparkles className="size-3.5" /> Nhà sưu tập
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs text-ink-soft">
          <span>Giải kỳ:</span>
          <button
            type="button"
            onClick={() => setPeriod('week')}
            className={cn('rounded-full px-2.5 py-1 font-semibold', period === 'week' ? 'bg-warn-soft text-warn' : 'hover:bg-paper-2')}
          >
            Tuần
          </button>
          <button
            type="button"
            onClick={() => setPeriod('month')}
            className={cn('rounded-full px-2.5 py-1 font-semibold', period === 'month' ? 'bg-warn-soft text-warn' : 'hover:bg-paper-2')}
          >
            Tháng
          </button>
          <span className="hidden sm:inline">• {formatCountdown(endsAt)}</span>
        </div>
      </div>

      {scoped.you ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gold/40 bg-paper px-4 py-3 text-sm">
          <div className="flex items-center gap-2.5">
            <Badge tone="ink">Hạng #{scoped.you.place}</Badge>
            <span className="font-semibold text-ink">
              {mode === 'strongest' ? 'Pet mạnh nhất của bạn' : 'Tổng bộ sưu tập của bạn'}
            </span>
          </div>
          <span className="font-bold text-gold-deep tabular-nums">
            {scoped.you.score.toLocaleString('vi-VN')} điểm · {scoped.you.speciesCount}/{PET_SPECIES.length} loài
          </span>
        </div>
      ) : null}

      <p className="text-xs text-ink-soft">
        Công thức điểm 1 Pet: (Level × 10) + (Bậc × 80) + Độ hiếm (Thường 50 / Hiếm 120 / Sử thi 250 / Huyền thoại 450) + Skin (+50).
      </p>

      <PetHonorPodiumAndList
        entries={scoped.entries}
        mode={mode}
        tiers={tiers}
        emptyText={scope === 'class' && !board.className ? 'Bạn chưa được xếp vào lớp nào.' : 'Chưa có học viên nào ấp nở Pet trong bảng này.'}
      />
    </div>
  )
}
