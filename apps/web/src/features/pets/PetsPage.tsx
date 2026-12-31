import { useAuth } from '@/app/AuthContext'
import { Button } from '@/components/ui/Button'
import { CornerNotice, flashError, flashNotice, type CornerNoticeState } from '@/components/ui/CornerNotice'
import { PageLoading } from '@/components/ui/LoadingScreen'
import { Modal } from '@/components/ui/Modal'
import { Badge, Card, Input, ProgressBar } from '@/components/ui/Primitives'
import { QueryErrorRedirect } from '@/features/errors/ErrorPages'
import { ApiError } from '@/lib/api'
import { cn } from '@/lib/cn'
import {
  INCUBATOR_PROGRESS_WEIGHTS,
  PET_EGGS,
  PET_EVOLUTION_REQUIREMENTS,
  PET_EVO_STONE_ID,
  PET_FOODS,
  PET_INCUBATOR_SLOTS,
  PET_RARITY_META,
  PET_SKINS,
  PET_SPECIES,
  getPetItemLabel,
  getPetSkinDef,
  getPetSpeciesDef,
  type HatchResultDto,
  type PetEggId,
  type PetFoodId,
  type PetInventoryItemId,
  type PetSkinId,
} from '@toeic/shared'
import { useWardrobe } from '@/features/honor/WardrobeContext'
import { parsePetTab, type PetTabId } from '@/features/honor/frame-wardrobe.utils'
import { CheckCircle2, Coins, Crown, Egg, Gift, Lock, ShoppingBag, Sparkles, Star, Trophy, Utensils } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AdminPetQuestsPanel } from './AdminPetQuestsPanel'
import { PetItemIcon } from './PetItemIcon'
import { PetModelViewer } from './PetModelViewer'
import {
  useBuyPetShop,
  useClaimPetQuest,
  useEquipPetSkin,
  useEvolvePet,
  useFeedPet,
  useHatchIncubator,
  usePetState,
  useSetActivePet,
  useSetPetDisplayStage,
  useStartIncubate,
} from './pets.queries'

export function PetsPage() {
  const { user, viewing } = useAuth()
  const { openWardrobe } = useWardrobe()
  const readonly = Boolean(viewing)
  const { data, isPending, error } = usePetState()
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = parsePetTab(searchParams.get('tab'))
  const [notice, setNotice] = useState<CornerNoticeState | null>(null)
  const [hatchModal, setHatchModal] = useState<HatchResultDto | null>(null)
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null)
  const [nicknameDraft, setNicknameDraft] = useState('')
  const [renamingId, setRenamingId] = useState<string | null>(null)

  function selectTab(next: PetTabId) {
    const params = new URLSearchParams(searchParams)
    if (next === 'garden') params.delete('tab')
    else params.set('tab', next)
    setSearchParams(params, { replace: true })
  }

  const startIncubate = useStartIncubate()
  const hatchIncubator = useHatchIncubator()
  const feedPet = useFeedPet()
  const evolvePet = useEvolvePet()
  const setActivePet = useSetActivePet()
  const equipSkin = useEquipPetSkin()
  const setDisplayStage = useSetPetDisplayStage()
  const claimQuest = useClaimPetQuest()
  const buyShop = useBuyPetShop()

  if (isPending) return <PageLoading message="Đang mở Vườn Pet…" />
  if (error || !data) return <QueryErrorRedirect error={error} />

  const activePet = data.activePet
  const activeSpecies = activePet ? getPetSpeciesDef(activePet.speciesId) : null
  const activeStageDef = activePet && activeSpecies ? activeSpecies.stages[activePet.displayStage - 1] : null
  const readyEggsCount = data.incubators.filter((s) => s.readyToHatch).length
  const claimableQuestsCount = data.quests.filter((q) => q.claimable).length
  const ownedSpeciesMap = new Map(data.pets.map((p) => [p.speciesId, p]))
  const unlockedSkinMap = new Map(data.unlockedSkins.map((s) => [s.skinId, s]))

  async function runAction<T>(fn: () => Promise<T>, okMsg: string | ((res: T) => string)) {
    try {
      const res = await fn()
      setNotice(flashNotice(typeof okMsg === 'function' ? okMsg(res) : okMsg))
      return res
    } catch (err) {
      setNotice(flashError(err instanceof ApiError ? err.message : 'Thao tác chưa thực hiện được.'))
      return null
    }
  }

  async function handleStartEgg(eggId: PetEggId, slotIndex: number) {
    const res = await runAction(() => startIncubate.mutateAsync({ eggId, slotIndex }), `Đã cho ${getPetItemLabel(eggId)} vào ổ ấp #${slotIndex + 1}!`)
    if (res) setSelectedSlot(null)
  }

  async function handleHatch(incubatorId: string) {
    const res = await runAction(
      () => hatchIncubator.mutateAsync({ incubatorId }),
      (r) =>
        r.outcome === 'NEW'
          ? `Chúc mừng! Bạn vừa ấp nở ${getPetSpeciesDef(r.speciesId).stages[0].name}!`
          : `Trùng loài — đã quy đổi +${r.bonusXp} EXP và ${r.bonusFoodQty}× ${getPetItemLabel(r.bonusFoodId ?? 'food-rare')}!`,
    )
    if (res) setHatchModal(res)
  }

  const nextEvoStage = activePet && activePet.stage < 3 ? ((activePet.stage + 1) as 2 | 3) : null
  const nextEvoReq = nextEvoStage ? PET_EVOLUTION_REQUIREMENTS[nextEvoStage] : null
  const canEvolve = Boolean(
    activePet &&
      nextEvoReq &&
      activePet.level >= nextEvoReq.minLevel &&
      (data.inventory[PET_EVO_STONE_ID] ?? 0) >= nextEvoReq.stones,
  )

  return (
    <div className="space-y-6">
      <CornerNotice notice={notice} />

      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-[0.08em] text-gold-deep uppercase">Học tập &amp; Đồng hành</p>
          <h1 className="serif mt-1 text-3xl font-bold sm:text-4xl">Vườn Pet Học Viện</h1>
          <p className="mt-1 max-w-[66ch] text-sm text-ink-soft">
            Hoàn thành bài tập, luyện đề và flashcard để ấp trứng, nuôi Pet lên cấp, tiến hóa 3 bậc và đeo Skin độc quyền Bảng xếp hạng.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openWardrobe('wallet')}
            title="Xem lịch sử Ví điểm thưởng"
            className="inline-flex items-center gap-1.5 rounded-full border border-warn/35 bg-warn-soft px-3.5 py-1.5 text-sm font-bold text-warn transition hover:bg-warn-soft/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
          >
            <Coins className="size-4" />
            <span className="tabular-nums">{data.rewardPoints.toLocaleString('vi-VN')} điểm</span>
          </button>
          <Link
            to={user?.role === 'STUDENT' ? '/honor?board=pets' : '/admin/honor?tab=boards&board=pets'}
            className="inline-flex items-center gap-1.5 rounded-full border border-button/40 bg-button-soft px-3.5 py-1.5 text-sm font-semibold text-ink transition hover:border-button"
          >
            <Trophy className="size-4 text-gold-deep" />
            <span>Xem BXH Pet</span>
          </Link>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-gold-deep/30 bg-button-soft px-3.5 py-1.5 text-sm font-semibold text-ink">
            <PetItemIcon itemId="evo-stone" size="xs" className="size-5" />
            <span className="tabular-nums">{data.inventory[PET_EVO_STONE_ID] ?? 0} Đá Tiến Hóa</span>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="ux-scroll flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
        {(
          [
            { id: 'garden', label: 'Vườn Pet & Tiến hóa', icon: Sparkles, badge: data.pets.length },
            { id: 'incubators', label: 'Ổ ấp Trứng', icon: Egg, badge: readyEggsCount },
            { id: 'quests', label: 'Nhiệm vụ & Bài tập', icon: Gift, badge: claimableQuestsCount },
            { id: 'shop', label: 'Shop Đổi Điểm', icon: ShoppingBag, badge: 0 },
          ] as const
        ).map((item) => {
          const Icon = item.icon
          const active = tab === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectTab(item.id)}
              className={cn(
                'inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                active
                  ? 'bg-button text-button-ink'
                  : 'border border-ink/10 bg-cream text-ink hover:border-gold-deep',
              )}
            >
              <Icon className="size-4" />
              <span>{item.label}</span>
              {item.badge > 0 ? (
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums',
                    active ? 'bg-white/20 text-button-ink' : 'bg-crimson text-white',
                  )}
                >
                  {item.badge}
                </span>
              ) : null}
            </button>
          )
        })}
      </div>

      {/* TAB 1: GARDEN & EVOLUTION */}
      {tab === 'garden' ? (
        <div className="space-y-6">
          {activePet && activeSpecies && activeStageDef ? (
            <Card className="p-5 sm:p-6">
              <div className="grid gap-6 lg:grid-cols-[auto_1fr]">
                <div className="flex flex-col items-center gap-3">
                  <PetModelViewer
                    speciesId={activePet.speciesId}
                    stage={activePet.displayStage}
                    skinId={activePet.equippedSkinId}
                    size="lg"
                  />
                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    <span
                      className="rounded-full border px-2.5 py-0.5 text-xs font-bold"
                      style={{
                        backgroundColor: PET_RARITY_META[activeSpecies.rarity].bg,
                        borderColor: PET_RARITY_META[activeSpecies.rarity].border,
                        color: PET_RARITY_META[activeSpecies.rarity].ink,
                      }}
                    >
                      {PET_RARITY_META[activeSpecies.rarity].label}
                    </span>
                    <Badge tone="gold">Bậc {activePet.stage}/3 · {activeSpecies.stages[activePet.stage - 1].title}</Badge>
                    {activePet.displayStage !== activePet.stage ? (
                      <Badge tone="teal">Ngoại hình Bậc {activePet.displayStage}</Badge>
                    ) : null}
                  </div>
                </div>

                <div className="min-w-0 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold tracking-wider text-gold-deep uppercase">Pet đồng hành chính</p>
                      <h2 className="serif mt-0.5 text-2xl font-bold sm:text-3xl">
                        {activePet.nickname || activeStageDef.name}
                      </h2>
                      <p className="text-sm text-ink-soft">
                        Loài: <span className="font-semibold text-ink">{activeStageDef.name}</span>
                        {activePet.equippedSkinId !== 'none' ? (
                          <> · Skin: <span className="font-semibold text-gold-deep">{getPetSkinDef(activePet.equippedSkinId).name}</span></>
                        ) : null}
                      </p>
                    </div>
                    {renamingId === activePet.id ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <Input
                          value={nicknameDraft}
                          onChange={(e) => setNicknameDraft(e.target.value)}
                          placeholder="Đặt biệt danh…"
                          className="h-9 w-44 text-sm"
                          maxLength={32}
                        />
                        <Button
                          variant="navy"
                          className="h-9 px-3 text-xs"
                          loading={setActivePet.isPending && setActivePet.variables?.petId === activePet.id}
                          disabled={readonly || setActivePet.isPending}
                          onClick={async () => {
                            await runAction(
                              () => setActivePet.mutateAsync({ petId: activePet.id, nickname: nicknameDraft }),
                              'Đã cập nhật biệt danh Pet.',
                            )
                            setRenamingId(null)
                          }}
                        >
                          Lưu
                        </Button>
                        <Button variant="ghost" className="h-9 px-2 text-xs" onClick={() => setRenamingId(null)}>
                          Hủy
                        </Button>
                      </div>
                    ) : (
                      <Button
                        variant="ghost"
                        className="text-xs"
                        disabled={readonly}
                        onClick={() => {
                          setNicknameDraft(activePet.nickname ?? '')
                          setRenamingId(activePet.id)
                        }}
                      >
                        Đổi biệt danh
                      </Button>
                    )}
                  </div>

                  {/* Level & EXP bar */}
                  <div className="rounded-2xl border border-gold/30 bg-paper-2/60 p-4">
                    <div className="mb-2 flex items-center justify-between text-sm font-semibold">
                      <span>Cấp độ {activePet.level}</span>
                      <span className="tabular-nums text-ink-soft">
                        {activePet.xpToNext ? `${activePet.xp} / ${activePet.xpToNext} EXP` : 'Đạt cấp tối đa (Lv.50)'}
                      </span>
                    </div>
                    <ProgressBar value={activePet.xpToNext ? (activePet.xp / activePet.xpToNext) * 100 : 100} />

                    {/* Evolution Action */}
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-gold/25 pt-3">
                      {nextEvoStage && nextEvoReq ? (
                        <>
                          <p className="text-xs text-ink-soft">
                            Tiến hóa lên <strong className="text-ink">Bậc {nextEvoStage} ({activeSpecies.stages[nextEvoStage - 1].name})</strong>: cần{' '}
                            <strong className="text-ink">Lv.{nextEvoReq.minLevel}</strong> &amp;{' '}
                            <strong className="text-ink">{nextEvoReq.stones} Đá Tiến Hóa</strong>.
                          </p>
                          <Button
                            variant={canEvolve ? 'gold' : 'paper'}
                            loading={evolvePet.isPending}
                            disabled={readonly || !canEvolve}
                            onClick={() =>
                              void runAction(
                                () => evolvePet.mutateAsync({ petId: activePet.id }),
                                `Tiến hóa thành công lên Bậc ${nextEvoStage}!`,
                              )
                            }
                          >
                            {evolvePet.isPending ? null : <Sparkles className="mr-1.5 size-4" />}
                            Tiến hóa Bậc {nextEvoStage}
                          </Button>
                        </>
                      ) : (
                        <p className="text-xs font-semibold text-success">✨ Pet đã đạt bậc tiến hóa tối thượng (Bậc 3/3)!</p>
                      )}
                    </div>
                  </div>

                  {/* Feed section */}
                  <div>
                    <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
                      <Utensils className="size-4 text-gold-deep" /> Cho ăn tăng EXP
                    </p>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      {PET_FOODS.map((food) => {
                        const qty = data.inventory[food.id] ?? 0
                        const meta = PET_RARITY_META[food.rarity]
                        return (
                          <button
                            key={food.id}
                            type="button"
                            disabled={readonly || qty <= 0 || feedPet.isPending || activePet.level >= 50}
                            onClick={() =>
                              void runAction(
                                () => feedPet.mutateAsync({ petId: activePet.id, foodId: food.id as PetFoodId, quantity: 1 }),
                                `Đã cho ăn ${food.name} (+${food.xp} EXP)!`,
                              )
                            }
                            className="flex min-w-0 flex-col items-start rounded-2xl border border-gold/30 bg-cream p-3 text-left transition hover:border-gold-deep disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <div className="flex w-full items-center justify-between gap-1">
                              <span
                                className="rounded-full px-2 py-0.5 text-[11px] font-bold"
                                style={{ backgroundColor: meta.bg, color: meta.ink }}
                              >
                                {meta.label}
                              </span>
                              <span className="text-xs font-bold tabular-nums text-ink">×{qty}</span>
                            </div>
                            <div className="mt-2 flex items-center gap-2.5">
                              <PetItemIcon itemId={food.id} size="md" />
                              <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-ink">{food.name}</p>
                                <p className="text-xs text-ink-soft">+{food.xp} EXP</p>
                              </div>
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {/* Appearance Stage Selector */}
                  <div>
                    <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
                      <Sparkles className="size-4 text-gold-deep" /> Tùy chỉnh ngoại hình bậc tiến hóa
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {activeSpecies.stages.map((st) => {
                        const unlocked = st.stage <= activePet.stage
                        const selected = activePet.displayStage === st.stage
                        return (
                          <button
                            key={st.stage}
                            type="button"
                            disabled={readonly || !unlocked || selected || setDisplayStage.isPending}
                            onClick={() =>
                              void runAction(
                                () => setDisplayStage.mutateAsync({ petId: activePet.id, displayStage: st.stage }),
                                `Đã chuyển ngoại hình sang Bậc ${st.stage} (${st.name})!`,
                              )
                            }
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                              selected
                                ? 'border-gold-deep bg-button text-button-ink'
                                : unlocked
                                  ? 'border-gold/35 bg-cream text-ink hover:border-gold-deep'
                                  : 'border-ink/10 bg-paper-2 text-ink-soft opacity-60',
                            )}
                          >
                            {!unlocked ? <Lock className="size-3" /> : null}
                            <span>Bậc {st.stage} · {st.name}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {/* Exclusive Skins Wardrobe */}
                  <div>
                    <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
                      <Crown className="size-4 text-warn" /> Skin độc quyền Bảng xếp hạng
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {PET_SKINS.map((skin) => {
                        const owned = skin.id === 'none' || unlockedSkinMap.has(skin.id)
                        const equipped = activePet.equippedSkinId === skin.id
                        return (
                          <button
                            key={skin.id}
                            type="button"
                            disabled={readonly || !owned || equipSkin.isPending}
                            onClick={() =>
                              void runAction(
                                () => equipSkin.mutateAsync({ petId: activePet.id, skinId: skin.id as PetSkinId }),
                                skin.id === 'none' ? 'Đã gỡ skin Pet.' : `Đã mặc skin ${skin.name}!`,
                              )
                            }
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                              equipped
                                ? 'border-gold-deep bg-button text-button-ink'
                                : owned
                                  ? 'border-gold/35 bg-cream text-ink hover:border-gold-deep'
                                  : 'border-ink/10 bg-paper-2 text-ink-soft opacity-60',
                            )}
                            title={skin.description}
                          >
                            {!owned ? <Lock className="size-3" /> : skin.badge ? <span>{skin.badge}</span> : null}
                            <span>{skin.name}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </Card>
          ) : (
            <Card className="p-6 text-center">
              <Egg className="mx-auto size-10 text-gold-deep" />
              <h2 className="serif mt-3 text-2xl font-bold">Bạn chưa có Pet nào</h2>
              <p className="mx-auto mt-1 max-w-md text-sm text-ink-soft">
                Vào mục <strong>Nhiệm vụ &amp; Bài tập</strong> hoặc <strong>Shop Đổi Điểm</strong> để nhận Trứng, sau đó đặt vào <strong>Ổ ấp Trứng</strong> và học bài để ấp nở người bạn đầu tiên!
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Button variant="gold" onClick={() => selectTab('quests')}>Xem Nhiệm vụ</Button>
                <Button variant="navy" onClick={() => selectTab('shop')}>Mở Shop Đổi Điểm</Button>
              </div>
            </Card>
          )}

          {/* Species Collection Grid */}
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="serif text-2xl font-bold">Bộ sưu tập {PET_SPECIES.length} loài Pet ({data.pets.length}/{PET_SPECIES.length})</h2>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {PET_SPECIES.map((sp) => {
                const owned = ownedSpeciesMap.get(sp.id)
                const meta = PET_RARITY_META[sp.rarity]
                const stageIdx = owned ? owned.displayStage : 1
                const stageName = sp.stages[stageIdx - 1].name
                return (
                  <Card
                    key={sp.id}
                    className={cn(
                      'flex min-w-0 flex-col items-center p-4 text-center transition',
                      owned?.isActive && 'ring-2 ring-gold-deep',
                      !owned && 'opacity-70',
                    )}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span
                        className="rounded-full px-2 py-0.5 text-[11px] font-bold"
                        style={{ backgroundColor: meta.bg, color: meta.ink }}
                      >
                        {meta.label}
                      </span>
                      {owned ? (
                        <span className="text-xs font-bold text-ink-soft">Lv.{owned.level} · Bậc {owned.stage}</span>
                      ) : (
                        <Lock className="size-3.5 text-ink-soft" />
                      )}
                    </div>
                    <div className={cn('my-2', !owned && 'grayscale brightness-90')}>
                      <PetModelViewer
                        speciesId={sp.id}
                        stage={stageIdx}
                        skinId={owned?.equippedSkinId ?? 'none'}
                        size="sm"
                        mode="2d"
                        interactive={false}
                      />
                    </div>
                    <p className="truncate font-semibold text-ink">{owned?.nickname || stageName}</p>
                    <p className="text-xs text-ink-soft">{owned ? sp.stages[owned.stage - 1].title : 'Chưa sở hữu'}</p>
                    {owned ? (
                      <Button
                        variant={owned.isActive ? 'paper' : 'navy'}
                        className="mt-3 w-full py-1.5 text-xs"
                        loading={setActivePet.isPending && setActivePet.variables?.petId === owned.id}
                        disabled={readonly || owned.isActive || setActivePet.isPending}
                        onClick={() =>
                          void runAction(
                            () => setActivePet.mutateAsync({ petId: owned.id }),
                            `Đã chọn ${owned.nickname || stageName} làm Pet đồng hành!`,
                          )
                        }
                      >
                        {owned.isActive ? 'Đang đồng hành' : 'Chọn đồng hành'}
                      </Button>
                    ) : null}
                  </Card>
                )
              })}
            </div>
          </div>
        </div>
      ) : null}

      {/* TAB 2: INCUBATORS */}
      {tab === 'incubators' ? (
        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="serif text-xl font-bold">Cách tích điểm ấp trứng bằng việc học thật</h2>
            <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-gold/25 bg-paper-2/60 p-3">
                <p className="font-bold text-ink">+{INCUBATOR_PROGRESS_WEIGHTS.flashcard} điểm / thẻ</p>
                <p className="text-ink-soft">Ôn Flashcard từ vựng</p>
              </div>
              <div className="rounded-xl border border-gold/25 bg-paper-2/60 p-3">
                <p className="font-bold text-ink">+{INCUBATOR_PROGRESS_WEIGHTS.vocabGame} điểm / ván</p>
                <p className="text-ink-soft">Hoàn thành Game từ vựng</p>
              </div>
              <div className="rounded-xl border border-gold/25 bg-paper-2/60 p-3">
                <p className="font-bold text-ink">+{INCUBATOR_PROGRESS_WEIGHTS.examSubmit} điểm / đề</p>
                <p className="text-ink-soft">Nộp bài Luyện đề ETS</p>
              </div>
              <div className="rounded-xl border border-gold/25 bg-paper-2/60 p-3">
                <p className="font-bold text-ink">+{INCUBATOR_PROGRESS_WEIGHTS.assignmentSubmit} điểm / bài</p>
                <p className="text-ink-soft">Hoàn thành Bài tập Thầy giao</p>
              </div>
            </div>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            {Array.from({ length: PET_INCUBATOR_SLOTS }, (_, slotIndex) => {
              const slot = data.incubators.find((s) => s.slotIndex === slotIndex)
              if (!slot) {
                return (
                  <Card key={slotIndex} className="flex flex-col items-center justify-center p-6 text-center">
                    <Egg className="size-10 text-ink-soft/60" />
                    <h3 className="mt-2 font-bold">Ổ ấp #{slotIndex + 1} đang trống</h3>
                    <p className="mt-1 text-xs text-ink-soft">Chọn 1 quả trứng trong kho để bắt đầu ấp.</p>
                    <Button
                      variant="navy"
                      className="mt-4"
                      disabled={readonly}
                      onClick={() => setSelectedSlot(slotIndex)}
                    >
                      Cho trứng vào ấp
                    </Button>
                  </Card>
                )
              }

              const egg = PET_EGGS.find((e) => e.id === slot.eggId)!
              const meta = PET_RARITY_META[egg.rarity]
              const pct = Math.min(100, Math.round((slot.progressPoints / slot.requiredPoints) * 100))

              return (
                <Card key={slot.id} className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span
                        className="rounded-full px-2.5 py-0.5 text-xs font-bold"
                        style={{ backgroundColor: meta.bg, color: meta.ink }}
                      >
                        Ổ ấp #{slotIndex + 1} · {meta.label}
                      </span>
                      <h3 className="serif mt-2 text-xl font-bold">{egg.name}</h3>
                    </div>
                    <span className="text-sm font-bold tabular-nums text-gold-deep">
                      {slot.progressPoints}/{slot.requiredPoints}
                    </span>
                  </div>
                  <div className="mt-3">
                    <ProgressBar value={pct} />
                  </div>
                  <p className="mt-2 text-xs text-ink-soft">{egg.description}</p>
                  <div className="mt-4">
                    <Button
                      variant={slot.readyToHatch ? 'gold' : 'paper'}
                      className="w-full"
                      loading={hatchIncubator.isPending && hatchIncubator.variables?.incubatorId === slot.id}
                      disabled={readonly || !slot.readyToHatch || hatchIncubator.isPending}
                      onClick={() => void handleHatch(slot.id)}
                    >
                      {slot.readyToHatch ? '✨ Ấp nở ngay!' : `Còn thiếu ${slot.requiredPoints - slot.progressPoints} điểm học`}
                    </Button>
                  </div>
                </Card>
              )
            })}
          </div>

          {/* Egg Inventory */}
          <Card className="p-5">
            <h3 className="serif text-xl font-bold">Kho Trứng của bạn</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {PET_EGGS.map((egg) => {
                const qty = data.inventory[egg.id] ?? 0
                const meta = PET_RARITY_META[egg.rarity]
                const freeSlot = Array.from({ length: PET_INCUBATOR_SLOTS }, (_, i) => i).find(
                  (i) => !data.incubators.some((s) => s.slotIndex === i),
                )
                return (
                  <div key={egg.id} className="flex min-w-0 flex-col justify-between rounded-2xl border border-gold/30 bg-paper-2/50 p-4">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ backgroundColor: meta.bg, color: meta.ink }}>
                          {meta.label}
                        </span>
                        <span className="text-sm font-bold tabular-nums">×{qty}</span>
                      </div>
                      <div className="mt-2 flex items-center gap-2.5">
                        <PetItemIcon itemId={egg.id} size="md" />
                        <p className="font-bold text-ink">{egg.name}</p>
                      </div>
                      <p className="mt-1 text-xs text-ink-soft">Cần {egg.hatchRequiredPoints} điểm học để nở.</p>
                    </div>
                    <Button
                      variant="navy"
                      className="mt-3 w-full py-1.5 text-xs"
                      loading={startIncubate.isPending && startIncubate.variables?.eggId === egg.id}
                      disabled={readonly || qty <= 0 || freeSlot === undefined || startIncubate.isPending}
                      onClick={() => freeSlot !== undefined && void handleStartEgg(egg.id, freeSlot)}
                    >
                      {freeSlot === undefined ? 'Ổ ấp đã đầy' : 'Đặt vào ổ ấp'}
                    </Button>
                  </div>
                )
              })}
            </div>
          </Card>
        </div>
      ) : null}

      {/* TAB 3: QUESTS */}
      {tab === 'quests' ? (
        <div className="space-y-4">
          {user?.role === 'ADMIN' && !readonly ? (
            <AdminPetQuestsPanel
              onNotice={(msg, isError) => setNotice(isError ? flashError(msg) : flashNotice(msg))}
            />
          ) : null}

          <div className="space-y-3">
            {data.quests.map((q) => {
              const pct = Math.min(100, Math.round((q.progress / q.target) * 100))
              const cycleBadge =
                q.cycle === 'DAILY'
                  ? { label: 'Hằng ngày', tone: 'teal' as const }
                  : q.cycle === 'WEEKLY'
                    ? { label: 'Hằng tuần', tone: 'gold' as const }
                    : { label: 'Sự kiện', tone: 'warn' as const }
              const ctaLabel = q.claimable
                ? q.metric === 'CHECK_IN'
                  ? 'Điểm danh nhận quà'
                  : 'Nhận thưởng'
                : 'Chưa đủ'
              return (
                <Card key={q.id} className="p-5">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={cycleBadge.tone}>{cycleBadge.label}</Badge>
                        <h3 className="font-bold text-ink">{q.title}</h3>
                        {q.cycle === 'EVENT' && q.endsAt ? (
                          <span className="text-xs font-medium text-ink-soft">
                            đến {new Date(q.endsAt).toLocaleDateString('vi-VN')}
                          </span>
                        ) : null}
                      </div>
                      <p className="text-sm text-ink-soft">{q.description}</p>
                      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-gold-deep">
                        <span>Phần thưởng:</span>
                        {q.rewardPetXp > 0 ? (
                          <span className="rounded-full border border-success/40 bg-success-soft px-2.5 py-0.5 text-success">
                            +{q.rewardPetXp} EXP Pet
                          </span>
                        ) : null}
                        {q.rewardPoints > 0 ? (
                          <span className="rounded-full border border-warn/40 bg-warn-soft px-2.5 py-0.5 text-warn">
                            +{q.rewardPoints} điểm thưởng
                          </span>
                        ) : null}
                        {q.rewards.map((r) => (
                          <span key={r.itemId} className="inline-flex items-center gap-1 rounded-full border border-gold/35 bg-paper-2 px-2.5 py-0.5 text-ink">
                            <PetItemIcon itemId={r.itemId} size="xs" className="size-4" />
                            +{r.quantity} {getPetItemLabel(r.itemId)}
                          </span>
                        ))}
                      </div>
                      {q.metric !== 'CHECK_IN' ? (
                        <div className="max-w-md pt-1">
                          <div className="mb-1 flex justify-between text-xs font-semibold text-ink-soft">
                            <span>Tiến độ</span>
                            <span className="tabular-nums">{q.progress}/{q.target} {q.unitLabel}</span>
                          </div>
                          <ProgressBar value={pct} />
                        </div>
                      ) : null}
                    </div>
                    <div className="shrink-0">
                      {q.claimed ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3.5 py-2 text-xs font-bold text-success">
                          <CheckCircle2 className="size-4" /> Đã nhận
                        </span>
                      ) : (
                        <Button
                          variant={q.claimable ? 'gold' : 'paper'}
                          loading={claimQuest.isPending && claimQuest.variables?.questId === q.id}
                          disabled={readonly || !q.claimable || claimQuest.isPending}
                          onClick={() =>
                            void runAction(
                              () => claimQuest.mutateAsync({ questId: q.id }),
                              `Đã nhận thưởng nhiệm vụ "${q.title}"!`,
                            )
                          }
                        >
                          {ctaLabel}
                        </Button>
                      )}
                    </div>
                  </div>
                </Card>
              )
            })}
          </div>
        </div>
      ) : null}

      {/* TAB 4: SHOP */}
      {tab === 'shop' ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.shop.map((item) => {
            const meta = PET_RARITY_META[item.rarity]
            const outOfQuota = item.remainingThisWeek !== null && item.remainingThisWeek <= 0
            const cantAfford = data.rewardPoints < item.pricePoints
            const ownedQty = data.inventory[item.itemId as PetInventoryItemId] ?? 0
            return (
              <Card key={item.itemId} className="flex min-w-0 flex-col justify-between p-5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full px-2.5 py-0.5 text-xs font-bold" style={{ backgroundColor: meta.bg, color: meta.ink }}>
                      {meta.label}
                    </span>
                    <span className="text-xs font-semibold text-ink-soft">Đang có: {ownedQty}</span>
                  </div>
                  <div className="mt-2 flex items-center gap-3">
                    <PetItemIcon itemId={item.itemId} size="lg" />
                    <h3 className="serif text-xl font-bold">{getPetItemLabel(item.itemId)}</h3>
                  </div>
                  <p className="mt-1 text-xs text-ink-soft">
                    {item.category === 'EGG'
                      ? PET_EGGS.find((e) => e.id === item.itemId)?.description
                      : item.category === 'FOOD'
                        ? PET_FOODS.find((f) => f.id === item.itemId)?.description
                        : 'Nguyên liệu bắt buộc để tiến hóa Pet lên Bậc 2 và Bậc 3.'}
                  </p>
                </div>

                <div className="mt-4 space-y-2 border-t border-gold/25 pt-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-warn">{item.pricePoints.toLocaleString('vi-VN')} điểm</span>
                    <span className="text-ink-soft">
                      {item.weeklyLimit === null ? 'Không giới hạn' : `Còn ${item.remainingThisWeek}/${item.weeklyLimit} tuần này`}
                    </span>
                  </div>
                  <Button
                    variant={!outOfQuota && !cantAfford ? 'gold' : 'paper'}
                    className="w-full"
                    loading={buyShop.isPending && buyShop.variables?.itemId === item.itemId}
                    disabled={readonly || outOfQuota || cantAfford || buyShop.isPending}
                    onClick={() =>
                      void runAction(
                        () => buyShop.mutateAsync({ itemId: item.itemId, quantity: 1 }),
                        `Đã đổi 1× ${getPetItemLabel(item.itemId)}!`,
                      )
                    }
                  >
                    {outOfQuota ? 'Hết lượt tuần này' : cantAfford ? 'Chưa đủ điểm' : 'Đổi ngay'}
                  </Button>
                </div>
              </Card>
            )
          })}
        </div>
      ) : null}

      {/* Egg Picker Modal for Empty Slot */}
      {selectedSlot !== null ? (
        <Modal
          onClose={() => setSelectedSlot(null)}
          title={`Chọn trứng đặt vào Ổ ấp #${selectedSlot + 1}`}
        >
          <div className="space-y-2.5">
            {PET_EGGS.map((egg) => {
              const qty = data.inventory[egg.id] ?? 0
              return (
                <div key={egg.id} className="flex items-center justify-between gap-3 rounded-xl border border-gold/30 p-3">
                  <div>
                    <p className="font-semibold text-ink">{egg.name} (×{qty})</p>
                    <p className="text-xs text-ink-soft">Cần {egg.hatchRequiredPoints} điểm học để nở</p>
                  </div>
                  <Button
                    variant="navy"
                    className="text-xs"
                    loading={startIncubate.isPending && startIncubate.variables?.eggId === egg.id}
                    disabled={readonly || qty <= 0 || startIncubate.isPending}
                    onClick={() => void handleStartEgg(egg.id, selectedSlot)}
                  >
                    Chọn
                  </Button>
                </div>
              )
            })}
          </div>
        </Modal>
      ) : null}

      {/* Hatch Reveal Modal */}
      {hatchModal ? (
        <Modal
          onClose={() => setHatchModal(null)}
          title={hatchModal.outcome === 'NEW' ? '🎉 Chúc mừng Pet mới nở!' : '✨ Quy đổi trùng loài thành công!'}
        >
          <div className="flex flex-col items-center space-y-4 text-center">
            <PetModelViewer speciesId={hatchModal.speciesId} stage={hatchModal.pet.stage} size="md" />
            <div>
              <h3 className="serif text-2xl font-bold">{getPetSpeciesDef(hatchModal.speciesId).stages[0].name}</h3>
              {hatchModal.outcome === 'DUPLICATE' ? (
                <p className="mt-1 text-sm text-ink-soft">
                  Bạn đã sở hữu loài này! Tự động cộng <strong className="text-ink">+{hatchModal.bonusXp} EXP</strong> và{' '}
                  <strong className="text-ink">
                    {hatchModal.bonusFoodQty}× {getPetItemLabel(hatchModal.bonusFoodId ?? 'food-rare')}
                  </strong>
                  .
                </p>
              ) : (
                <p className="mt-1 text-sm text-ink-soft">
                  Chào mừng người bạn mới vào bộ sưu tập! Hãy cho ăn và tiến hóa lên Bậc 3 nhé.
                </p>
              )}
            </div>
            <div className="flex gap-2">
              <Button
                variant="gold"
                onClick={() => {
                  setHatchModal(null)
                  selectTab('garden')
                }}
              >
                <Star className="mr-1.5 size-4" /> Xem trong Vườn Pet
              </Button>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  )
}
