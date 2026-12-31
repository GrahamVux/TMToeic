import { useAuth } from '@/app/AuthContext'
import { Button } from '@/components/ui/Button'
import { PageLoading } from '@/components/ui/LoadingScreen'
import { Modal } from '@/components/ui/Modal'
import { Badge, Card, Input } from '@/components/ui/Primitives'
import { QueryErrorRedirect } from '@/features/errors/ErrorPages'
import { PetItemIcon } from '@/features/pets/PetItemIcon'
import { useAdminGrantPetItem } from '@/features/pets/pets.queries'
import { useStaffHonor } from '@/features/progress/progress.queries'
import { useStudents } from '@/features/teacher/users/users.queries'
import { ApiError } from '@/lib/api'
import { cn } from '@/lib/cn'
import {
  DEFAULT_HONOR_REWARD_CONFIG,
  DEFAULT_PET_HONOR_REWARD_CONFIG,
  PET_INVENTORY_ITEM_IDS,
  PET_SKINS,
  getFrameDef,
  getPetItemLabel,
  getPetSpeciesDef,
  type HonorPeriod,
  type HonorRewardConfig,
  type HonorScope,
  type HonorSettlementDto,
  type PetEggId,
  type PetHonorPeriod,
  type PetInventoryItemId,
  type PetLeaderboardMode,
  type PetSkinId,
} from '@toeic/shared'
import { CheckCircle2, Gift, History, Layers, PlusCircle, Shield, Sparkles, Trophy, Users } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { StaffHonorBoards } from './HonorBoards'
import { HonorRewardConfigSection, PetRewardConfigSection } from './HonorRewardConfigSection'
import { PetHonorPodiumAndList } from './PetHonorBoards'
import {
  clampPetItemQty,
  clampRewardPoints,
  cloneHonorConfig,
  isHonorConfigEqual,
  isHonorScopeConfigEqual,
  isPetConfigEqual,
} from './honor-reward-config.utils'
import {
  useAdjustPoints,
  useEarlySettle,
  useSettlePetHonor,
  useStaffPetHonor,
  useUpdateHonorConfig,
} from './honor.queries'

type AdminHonorTab = 'boards' | 'rewards' | 'grant' | 'history'
type BoardSwitch = 'study' | 'pets'
type GrantMode = 'POINTS' | 'STUDY_POINTS' | 'ITEM' | 'SKIN'
type HistoryFilter = 'ALL' | 'STUDY' | 'PET'

export function StaffHonorPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  const canAwardStudents =
    isAdmin || Boolean(user?.permissions?.createStudents || user?.permissions?.manageAssignments || user?.permissions?.viewProgress)

  const [params, setParams] = useSearchParams()
  const rawTab = params.get('tab') as AdminHonorTab | null
  const allowedTabs: AdminHonorTab[] = [
    'boards',
    ...(isAdmin ? (['rewards'] as const) : []),
    ...(canAwardStudents ? (['grant'] as const) : []),
    ...(isAdmin ? (['history'] as const) : []),
  ]
  const tab: AdminHonorTab = rawTab && allowedTabs.includes(rawTab) ? rawTab : 'boards'
  const boardSwitch: BoardSwitch = params.get('board') === 'pets' ? 'pets' : 'study'

  function selectTab(next: AdminHonorTab) {
    const p = new URLSearchParams(params)
    if (next === 'boards') p.delete('tab')
    else p.set('tab', next)
    setParams(p, { replace: true })
  }

  function selectBoard(next: BoardSwitch) {
    const p = new URLSearchParams(params)
    if (next === 'study') p.delete('board')
    else p.set('board', 'pets')
    setParams(p, { replace: true })
  }

  const studyQuery = useStaffHonor()
  const petQuery = useStaffPetHonor(true)
  const updateConfig = useUpdateHonorConfig()
  const adjustPoints = useAdjustPoints()
  const earlySettle = useEarlySettle()
  const settlePet = useSettlePetHonor()
  const grantPetItem = useAdminGrantPetItem()

  const [period, setPeriod] = useState<HonorPeriod>('week')
  const [studyScope, setStudyScope] = useState<string>('center')
  const [petMode, setPetMode] = useState<PetLeaderboardMode>('strongest')
  const [petPeriod, setPetPeriod] = useState<PetHonorPeriod>('week')
  const [petScope, setPetScope] = useState<string>('center') // 'center' or classId
  const [rewardSubTab, setRewardSubTab] = useState<'study' | 'pet'>('study')
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('ALL')

  const [settlingKey, setSettlingKey] = useState<string | null>(null)
  const [pendingStudySettle, setPendingStudySettle] = useState<{
    scope: HonorScope
    period: HonorPeriod
    classId?: string
    label: string
    periodLabel: string
  } | null>(null)
  const [pendingPetSettle, setPendingPetSettle] = useState<{
    scope: HonorScope
    mode: PetLeaderboardMode
    period: PetHonorPeriod
    classId?: string
    label: string
  } | null>(null)

  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState('')
  const [draftConfig, setDraftConfig] = useState<HonorRewardConfig | null>(null)

  // Shared student picker for Tab 3 (Grant & Adjust)
  const [grantMode, setGrantMode] = useState<GrantMode>('POINTS')
  const [studentSearch, setStudentSearch] = useState('')
  const [selectedStudentId, setSelectedStudentId] = useState('')
  const [deltaStr, setDeltaStr] = useState('50')
  const [reason, setReason] = useState('')
  const [petStudyPoints, setPetStudyPoints] = useState('30')
  const [petGrantItemId, setPetGrantItemId] = useState<PetInventoryItemId>('egg-rare')
  const [petGrantQty, setPetGrantQty] = useState('1')
  const [petGrantSkinId, setPetGrantSkinId] = useState<PetSkinId>('skin-seasonal-champion')

  const students = useStudents({ q: studentSearch.trim(), status: 'ACTIVE', classId: '', page: 1, pageSize: 20 }, canAwardStudents)

  useEffect(() => {
    const firstId = students.data?.items[0]?.id ?? ''
    if (!selectedStudentId && firstId) setSelectedStudentId(firstId)
  }, [students.data?.items, selectedStudentId])

  const petOwnerByUser = useMemo(() => {
    const map = new Map<string, { score: number; speciesCount: number; name: string; level: number }>()
    for (const e of petQuery.data?.center.collector.entries ?? []) {
      map.set(e.userId, {
        score: e.score,
        speciesCount: e.speciesCount,
        name: e.featuredPet.nickname || getPetSpeciesDef(e.featuredPet.speciesId).stages[e.featuredPet.stage - 1].name,
        level: e.featuredPet.level,
      })
    }
    return map
  }, [petQuery.data?.center.collector.entries])

  const combinedHistory = useMemo(() => {
    const studyRows = (studyQuery.data?.settlements ?? []).map((s) => ({ ...s, kind: 'STUDY' as const }))
    const petRows = (petQuery.data?.settlements ?? []).map((s) => ({ ...s, kind: 'PET' as const }))
    return [...studyRows, ...petRows]
      .filter((r) => historyFilter === 'ALL' || r.kind === historyFilter)
      .sort((a, b) => Date.parse(b.settledAt) - Date.parse(a.settledAt))
  }, [studyQuery.data?.settlements, petQuery.data?.settlements, historyFilter])

  if (studyQuery.isPending) return <PageLoading message="Đang tải bảng xếp hạng…" />
  if (studyQuery.error || !studyQuery.data) return <QueryErrorRedirect error={studyQuery.error} />

  const data = studyQuery.data
  const petData = petQuery.data
  const config = draftConfig ?? data.rewardConfig
  const savedPetConfig = data.rewardConfig.pet ?? DEFAULT_PET_HONOR_REWARD_CONFIG
  const petConfig = config.pet ?? DEFAULT_PET_HONOR_REWARD_CONFIG
  const studyConfigDirty =
    !isHonorScopeConfigEqual(config.class, data.rewardConfig.class) ||
    !isHonorScopeConfigEqual(config.center, data.rewardConfig.center)
  const petConfigDirty = !isPetConfigEqual(config.pet, data.rewardConfig.pet)
  const isConfigDirty = studyConfigDirty || petConfigDirty

  const selectedStudent = students.data?.items.find((s) => s.id === selectedStudentId) ?? null
  const selectedStudentPet = selectedStudent ? petOwnerByUser.get(selectedStudent.id) : undefined

  const effectiveStudyScope =
    studyScope === 'center' || data.classes.some((c) => c.classId === studyScope) ? studyScope : 'center'
  const activeStudyBoard =
    effectiveStudyScope === 'center'
      ? data.center[period]
      : (data.classes.find((c) => c.classId === effectiveStudyScope)?.boards[period] ?? data.center[period])

  const effectivePetScope =
    petScope === 'center' || (petData?.classes.some((c) => c.classId === petScope) ?? false) ? petScope : 'center'
  const activePetClass = effectivePetScope === 'center' ? null : (petData?.classes.find((c) => c.classId === effectivePetScope) ?? null)
  const activePetBoard = activePetClass ? activePetClass.boards[petMode] : petData?.center[petMode]
  const activePetEntries = activePetBoard?.entries ?? []
  const activePetRewardScope: HonorScope = activePetClass ? 'class' : 'center'
  const activePetClassName = activePetClass ? activePetClass.className : 'Toàn Trung Tâm'

  const isViewingPets = tab === 'boards' && boardSwitch === 'pets'
  const totalSettlements = (data.settlements?.length ?? 0) + (petData?.settlements?.length ?? 0)

  function setTierField(
    scope: HonorScope,
    p: HonorPeriod,
    place: 1 | 2 | 3,
    patch: Partial<{ points: number; petSkinId: PetSkinId; petEggId: PetEggId | null }>,
  ) {
    const normalizedPatch = patch.points !== undefined ? { ...patch, points: clampRewardPoints(patch.points) } : patch
    setDraftConfig((prev) => {
      const base = cloneHonorConfig(prev ?? data.rewardConfig)
      base[scope][p] = base[scope][p].map((t) => (t.place === place ? { ...t, ...normalizedPatch } : t))
      return base
    })
  }

  function setPetTierField(
    scope: HonorScope,
    p: PetHonorPeriod,
    place: 1 | 2 | 3,
    patch: Partial<{ points: number; itemId: PetInventoryItemId | null; itemQty: number }>,
  ) {
    setDraftConfig((prev) => {
      const base = cloneHonorConfig(prev ?? data.rewardConfig)
      const curPet = base.pet!
      curPet[scope][p] = curPet[scope][p].map((t) => {
        if (t.place !== place) return t
        const next = { ...t, ...patch }
        if (patch.points !== undefined) next.points = clampRewardPoints(patch.points)
        if (next.itemId === null) {
          next.itemQty = 0
        } else {
          const rawQty = patch.itemQty !== undefined ? patch.itemQty : next.itemQty
          next.itemQty = Math.max(1, clampPetItemQty(rawQty))
        }
        return next
      })
      base.pet = curPet
      return base
    })
  }

  function resetStudyToSaved() {
    setDraftConfig((prev) => {
      if (!prev) return null
      const next = cloneHonorConfig(prev)
      const saved = cloneHonorConfig(data.rewardConfig)
      next.class = saved.class
      next.center = saved.center
      return isHonorConfigEqual(next, data.rewardConfig) ? null : next
    })
  }

  function resetPetToSaved() {
    setDraftConfig((prev) => {
      if (!prev) return null
      const next = cloneHonorConfig(prev)
      next.pet = cloneHonorConfig(data.rewardConfig).pet
      return isHonorConfigEqual(next, data.rewardConfig) ? null : next
    })
  }

  function resetStudyToDefault() {
    setDraftConfig((prev) => {
      const next = cloneHonorConfig(prev ?? data.rewardConfig)
      const defaults = cloneHonorConfig(DEFAULT_HONOR_REWARD_CONFIG)
      next.class = defaults.class
      next.center = defaults.center
      return isHonorConfigEqual(next, data.rewardConfig) ? null : next
    })
  }

  function resetPetToDefault() {
    setDraftConfig((prev) => {
      const next = cloneHonorConfig(prev ?? data.rewardConfig)
      next.pet = cloneHonorConfig(DEFAULT_HONOR_REWARD_CONFIG).pet
      return isHonorConfigEqual(next, data.rewardConfig) ? null : next
    })
  }

  async function saveConfig() {
    setNotice('')
    setActionError('')
    try {
      await updateConfig.mutateAsync(config)
      setDraftConfig(null)
      setNotice('Đã lưu cấu hình mức thưởng Top 3 (Học tập & Pet).')
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Không lưu được cấu hình.')
    }
  }

  async function submitGrant() {
    setNotice('')
    setActionError('')
    if (!selectedStudentId) {
      setActionError('Hãy chọn một học viên.')
      return
    }
    if (reason.trim().length < 2) {
      setActionError('Nhập lý do thưởng (tối thiểu 2 ký tự).')
      return
    }
    const effectiveMode: GrantMode = isAdmin ? grantMode : grantMode === 'STUDY_POINTS' ? 'STUDY_POINTS' : 'POINTS'

    try {
      if (effectiveMode === 'POINTS') {
        const delta = Math.trunc(Number(deltaStr))
        if (!Number.isFinite(delta) || delta === 0) {
          setActionError('Nhập số điểm khác 0.')
          return
        }
        const res = await adjustPoints.mutateAsync({ userId: selectedStudentId, delta, reason: reason.trim() })
        setReason('')
        setNotice(`Đã cập nhật ví điểm (số dư mới: ${res.rewardPoints.toLocaleString('vi-VN')} điểm).`)
      } else {
        const qty = Math.max(1, Math.min(100, Math.trunc(Number(petGrantQty) || 1)))
        const studyPoints = Math.max(1, Math.min(500, Math.trunc(Number(petStudyPoints) || 30)))
        const res = await grantPetItem.mutateAsync(
          effectiveMode === 'ITEM'
            ? { userId: selectedStudentId, kind: 'ITEM', itemId: petGrantItemId, quantity: qty, reason: reason.trim() }
            : effectiveMode === 'SKIN'
              ? { userId: selectedStudentId, kind: 'SKIN', skinId: petGrantSkinId, quantity: 1, expiresDays: null, reason: reason.trim() }
              : { userId: selectedStudentId, kind: 'STUDY_POINTS', quantity: 1, studyPoints, reason: reason.trim() },
        )
        setReason('')
        setNotice(
          effectiveMode === 'ITEM'
            ? `Đã tặng ${qty}× ${getPetItemLabel(petGrantItemId)} cho ${res.fullName}.`
            : effectiveMode === 'SKIN'
              ? `Đã tặng Skin Pet cho ${res.fullName}.`
              : `Đã thưởng +${studyPoints} điểm học ấp trứng cho ${res.fullName}.`,
        )
      }
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Không thực hiện được thao tác.')
    }
  }

  async function confirmStudySettle() {
    if (!pendingStudySettle) return
    const target = pendingStudySettle
    const key = target.scope === 'center' ? 'center' : `class:${target.classId}`
    setSettlingKey(key)
    setNotice('')
    setActionError('')
    try {
      const res = await earlySettle.mutateAsync({ scope: target.scope, period: target.period, classId: target.classId })
      setNotice(`Đã chốt thưởng ${target.label}: trao giải cho ${res.winners.length} học viên Top 3.`)
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Không chốt thưởng được.')
    } finally {
      setSettlingKey(null)
      setPendingStudySettle(null)
    }
  }

  async function confirmPetSettle() {
    if (!pendingPetSettle) return
    const target = pendingPetSettle
    setNotice('')
    setActionError('')
    try {
      const res = await settlePet.mutateAsync({
        scope: target.scope,
        mode: target.mode,
        period: target.period,
        classId: target.classId,
      })
      setNotice(`Đã chốt BXH Pet (${target.label}): trao giải cho ${res.winners.length} học viên Top 3.`)
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Không chốt thưởng Pet được.')
    } finally {
      setPendingPetSettle(null)
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="serif text-3xl font-bold sm:text-4xl">Bảng xếp hạng &amp; Vinh danh</h1>
          <p className="mt-1 text-sm text-ink-soft">
            Theo dõi thứ hạng Học tập và Pet, cấu hình phần thưởng Top 3 và trao điểm cho học viên.
          </p>
        </div>
      </header>

      {/* Compact single-strip KPI summary */}
      <div className="grid grid-cols-2 divide-y divide-ink/10 overflow-hidden rounded-2xl border border-ink/12 bg-cream sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="px-4 py-3.5">
          <p className="text-xs font-medium text-ink-soft">Kỳ đang xem</p>
          <p className="mt-0.5 text-lg font-bold text-ink tabular-nums">
            {isViewingPets
              ? `Kỳ Pet · ${petPeriod === 'week' ? 'Tuần' : 'Tháng'}`
              : period === 'week'
                ? `Tuần ${data.weekStart}`
                : period === 'month'
                  ? data.monthKey
                  : data.yearKey}
          </p>
        </div>
        <div className="px-4 py-3.5">
          <p className="text-xs font-medium text-ink-soft">
            {isViewingPets ? 'Chủ Pet trên bảng' : 'Học viên có EXP'}
          </p>
          <p className="mt-0.5 text-lg font-bold text-ink tabular-nums">
            {isViewingPets ? (activePetBoard?.participants ?? 0) : (activeStudyBoard?.participants ?? 0)}
          </p>
        </div>
        <div className="px-4 py-3.5">
          <p className="text-xs font-medium text-ink-soft">Lớp hoạt động</p>
          <p className="mt-0.5 text-lg font-bold text-ink tabular-nums">{data.classes.length}</p>
        </div>
        <div className="px-4 py-3.5">
          <p className="text-xs font-medium text-ink-soft">Lượt chốt hiển thị</p>
          <p className="mt-0.5 text-lg font-bold text-ink tabular-nums">{totalSettlements}</p>
        </div>
      </div>

      {/* 4 Primary Admin Tabs */}
      <nav className="flex flex-wrap gap-2 border-b border-ink/12 pb-3" aria-label="Quản trị xếp hạng">
        {(
          [
            { id: 'boards', label: 'Bảng xếp hạng', icon: Trophy, show: true },
            { id: 'rewards', label: 'Cấu hình giải Top 3', icon: Layers, show: isAdmin },
            { id: 'grant', label: 'Thưởng & Điều chỉnh', icon: PlusCircle, show: canAwardStudents },
            { id: 'history', label: 'Lịch sử chốt kỳ', icon: History, show: isAdmin },
          ] as const
        )
          .filter((item) => item.show)
          .map((item) => {
            const Icon = item.icon
            const active = tab === item.id
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => selectTab(item.id)}
                className={cn(
                  'inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                  active ? 'bg-button text-button-ink' : 'bg-paper-2 text-ink-soft hover:bg-button-soft hover:text-ink',
                )}
              >
                <Icon className="size-4" />
                {item.label}
              </button>
            )
          })}
      </nav>

      {notice ? (
        <div role="status" className="flex items-center gap-2 rounded-2xl border border-success/35 bg-success-soft px-4 py-3 text-sm font-medium text-ink">
          <CheckCircle2 className="size-4 text-success" /> {notice}
        </div>
      ) : null}
      {actionError ? (
        <p role="alert" className="rounded-2xl border border-danger/25 bg-danger-soft px-4 py-3 text-sm text-danger">
          {actionError}
        </p>
      ) : null}

      {/* TAB 1: BOARDS (Study / Pet) */}
      {tab === 'boards' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center rounded-full bg-paper-2 p-1">
              <button
                type="button"
                aria-pressed={boardSwitch === 'study'}
                onClick={() => selectBoard('study')}
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                  boardSwitch === 'study' ? 'bg-cream text-ink shadow-xs' : 'text-ink-soft hover:text-ink',
                )}
              >
                <Trophy className="size-3.5" /> BXH Học tập
              </button>
              <button
                type="button"
                aria-pressed={boardSwitch === 'pets'}
                onClick={() => selectBoard('pets')}
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                  boardSwitch === 'pets' ? 'bg-cream text-ink shadow-xs' : 'text-ink-soft hover:text-ink',
                )}
              >
                <Sparkles className="size-3.5" /> BXH Pet
              </button>
            </div>
          </div>

          {boardSwitch === 'study' ? (
            <StaffHonorBoards
              honor={data}
              period={period}
              onPeriodChange={setPeriod}
              scopeKey={effectiveStudyScope}
              onScopeChange={setStudyScope}
              canSettle={isAdmin}
              settlingKey={settlingKey}
              onEarlySettle={(scope, classId) => {
                const label = scope === 'center' ? 'Toàn Trung Tâm' : data.classes.find((c) => c.classId === classId)?.className ?? 'Lớp'
                const periodLabel = period === 'week' ? 'Tuần' : period === 'month' ? 'Tháng' : 'Năm'
                setActionError('')
                setPendingStudySettle({ scope, period, classId, label, periodLabel })
              }}
            />
          ) : petQuery.isPending ? (
            <PageLoading message="Đang tải BXH Pet…" />
          ) : petQuery.error || !petData ? (
            <QueryErrorRedirect error={petQuery.error} />
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ink/12 bg-cream p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Phạm vi BXH Pet"
                    value={effectivePetScope}
                    onChange={(e) => setPetScope(e.target.value)}
                    className="h-10 rounded-xl border border-ink/15 bg-paper px-3 text-xs font-semibold text-ink outline-none transition focus:border-button focus:ring-2 focus:ring-button/30"
                  >
                    <option value="center">Toàn Trung Tâm</option>
                    {petData.classes.map((c) => (
                      <option key={c.classId} value={c.classId}>
                        Lớp: {c.className}
                      </option>
                    ))}
                  </select>

                  <div className="inline-flex flex-wrap items-center rounded-full bg-paper-2 p-1" role="group" aria-label="Chế độ BXH Pet">
                    <button
                      type="button"
                      aria-pressed={petMode === 'strongest'}
                      onClick={() => setPetMode('strongest')}
                      className={cn(
                        'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                        petMode === 'strongest' ? 'bg-cream text-ink shadow-xs' : 'text-ink-soft hover:text-ink',
                      )}
                    >
                      <Shield className="size-3.5" /> Pet mạnh nhất
                    </button>
                    <button
                      type="button"
                      aria-pressed={petMode === 'collector'}
                      onClick={() => setPetMode('collector')}
                      className={cn(
                        'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                        petMode === 'collector' ? 'bg-cream text-ink shadow-xs' : 'text-ink-soft hover:text-ink',
                      )}
                    >
                      <Users className="size-3.5" /> Nhà sưu tập
                    </button>
                  </div>

                  <div className="inline-flex items-center rounded-full bg-paper-2 p-1" role="group" aria-label="Kỳ chốt thưởng Pet">
                    <button
                      type="button"
                      aria-pressed={petPeriod === 'week'}
                      onClick={() => setPetPeriod('week')}
                      className={cn(
                        'h-8 rounded-full px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                        petPeriod === 'week' ? 'bg-cream text-ink shadow-xs' : 'text-ink-soft hover:text-ink',
                      )}
                    >
                      Tuần
                    </button>
                    <button
                      type="button"
                      aria-pressed={petPeriod === 'month'}
                      onClick={() => setPetPeriod('month')}
                      className={cn(
                        'h-8 rounded-full px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                        petPeriod === 'month' ? 'bg-cream text-ink shadow-xs' : 'text-ink-soft hover:text-ink',
                      )}
                    >
                      Tháng
                    </button>
                  </div>
                </div>

                {isAdmin ? (
                  <Button
                    type="button"
                    variant="gold"
                    className="h-10 px-4 py-0 text-xs"
                    disabled={activePetEntries.length === 0 || settlePet.isPending}
                    onClick={() =>
                      setPendingPetSettle({
                        scope: activePetRewardScope,
                        mode: petMode,
                        period: petPeriod,
                        classId: activePetClass?.classId,
                        label: `${activePetClassName} · ${petMode === 'strongest' ? 'Pet mạnh nhất' : 'Nhà sưu tập'} · ${petPeriod === 'week' ? 'Tuần' : 'Tháng'}`,
                      })
                    }
                  >
                    Chốt thưởng kỳ {petPeriod === 'week' ? 'Tuần' : 'Tháng'}
                  </Button>
                ) : null}
              </div>

              <PetHonorPodiumAndList
                entries={activePetEntries}
                mode={petMode}
                tiers={petData.rewardConfig[activePetRewardScope][petPeriod]}
                emptyText="Chưa có học viên nào sở hữu Pet trong phạm vi này."
              />
            </div>
          )}
        </div>
      ) : null}

      {/* TAB 2: REWARD CONFIG (Admin only) */}
      {tab === 'rewards' && isAdmin ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center rounded-full bg-paper-2 p-1">
              <button
                type="button"
                aria-pressed={rewardSubTab === 'study'}
                onClick={() => setRewardSubTab('study')}
                className={cn(
                  'inline-flex h-8 items-center gap-2 rounded-full px-3.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                  rewardSubTab === 'study' ? 'bg-cream text-ink shadow-xs' : 'text-ink-soft hover:text-ink',
                )}
              >
                Giải BXH Học tập
                {studyConfigDirty ? <span className="size-2 rounded-full bg-warn" aria-label="Có thay đổi chưa lưu" /> : null}
              </button>
              <button
                type="button"
                aria-pressed={rewardSubTab === 'pet'}
                onClick={() => setRewardSubTab('pet')}
                className={cn(
                  'inline-flex h-8 items-center gap-2 rounded-full px-3.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                  rewardSubTab === 'pet' ? 'bg-cream text-ink shadow-xs' : 'text-ink-soft hover:text-ink',
                )}
              >
                Giải BXH Pet
                {petConfigDirty ? <span className="size-2 rounded-full bg-warn" aria-label="Có thay đổi chưa lưu" /> : null}
              </button>
            </div>
          </div>

          {rewardSubTab === 'study' ? (
            <HonorRewardConfigSection
              config={config}
              savedConfig={data.rewardConfig}
              isSaving={updateConfig.isPending}
              hasOtherUnsavedChanges={petConfigDirty}
              canSave={isConfigDirty}
              onChangeTier={setTierField}
              onResetToSaved={resetStudyToSaved}
              onResetToDefault={resetStudyToDefault}
              onSave={() => void saveConfig()}
            />
          ) : (
            <PetRewardConfigSection
              config={petConfig}
              savedConfig={savedPetConfig}
              isSaving={updateConfig.isPending}
              hasOtherUnsavedChanges={studyConfigDirty}
              canSave={isConfigDirty}
              onChangeTier={setPetTierField}
              onResetToSaved={resetPetToSaved}
              onResetToDefault={resetPetToDefault}
              onSave={() => void saveConfig()}
            />
          )}
        </div>
      ) : null}

      {/* TAB 3: GRANT & ADJUST (Unified 2-column picker + action tabs) */}
      {tab === 'grant' && canAwardStudents ? (
        <div className="grid gap-6 lg:grid-cols-[340px_1fr] lg:items-start">
          <Card className="space-y-4 p-5">
            <h2 className="serif text-xl font-bold">Chọn học viên</h2>
            <Input
              className="h-10"
              placeholder="Tìm tên hoặc mã TM-…"
              value={studentSearch}
              onChange={(e) => {
                setStudentSearch(e.target.value)
                setSelectedStudentId('')
              }}
            />
            <select
              aria-label="Chọn tài khoản học viên"
              size={6}
              className="w-full rounded-xl border border-ink/15 bg-cream p-1.5 text-sm outline-none focus:border-button"
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
            >
              {(students.data?.items ?? []).map((s) => (
                <option key={s.id} value={s.id} className="rounded-lg px-2 py-1.5">
                  {s.fullName} ({s.studentCode ?? s.username}) — {s.rewardPoints}đ
                </option>
              ))}
            </select>
            {selectedStudent ? (
              <div className="rounded-xl bg-paper p-3 text-xs space-y-1">
                <p className="font-bold text-ink">{selectedStudent.fullName}</p>
                <p className="text-ink-soft tabular-nums">
                  Ví điểm: <strong className="text-warn">{selectedStudent.rewardPoints.toLocaleString('vi-VN')}đ</strong>
                </p>
                <p className="text-ink-soft">
                  {selectedStudentPet
                    ? `Pet nổi bật: ${selectedStudentPet.name} Lv.${selectedStudentPet.level} (${selectedStudentPet.score}đ · ${selectedStudentPet.speciesCount} loài)`
                    : 'Chưa ấp nở Pet nào'}
                </p>
              </div>
            ) : null}
          </Card>

          <Card className="space-y-5 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="serif text-xl font-bold">Loại thưởng &amp; điều chỉnh</h2>
              <div className="inline-flex flex-wrap items-center rounded-full bg-paper-2 p-1">
                {(
                  [
                    { id: 'POINTS', label: isAdmin ? 'Cộng / Trừ điểm' : 'Thưởng điểm', show: true },
                    { id: 'STUDY_POINTS', label: 'Điểm học ấp trứng', show: true },
                    { id: 'ITEM', label: 'Vật phẩm Pet', show: isAdmin },
                    { id: 'SKIN', label: 'Skin Pet', show: isAdmin },
                  ] as const
                )
                  .filter((x) => x.show)
                  .map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={grantMode === m.id}
                      onClick={() => setGrantMode(m.id)}
                      className={cn(
                        'h-8 rounded-full px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                        grantMode === m.id ? 'bg-cream text-ink shadow-xs' : 'text-ink-soft hover:text-ink',
                      )}
                    >
                      {m.label}
                    </button>
                  ))}
              </div>
            </div>

            {grantMode === 'POINTS' ? (
              <label className="block max-w-xs text-xs font-semibold text-ink">
                {isAdmin ? 'Số điểm thay đổi (nhập số âm để trừ)' : 'Số điểm thưởng (dương)'}
                <Input
                  type="number"
                  min={isAdmin ? undefined : 1}
                  value={deltaStr}
                  onChange={(e) => setDeltaStr(e.target.value)}
                  className="mt-1.5 h-10 text-base font-bold tabular-nums"
                />
              </label>
            ) : grantMode === 'STUDY_POINTS' ? (
              <label className="block max-w-xs text-xs font-semibold text-ink">
                Điểm học cộng vào ổ ấp trứng (1–500)
                <Input
                  type="number"
                  min={1}
                  max={500}
                  value={petStudyPoints}
                  onChange={(e) => setPetStudyPoints(e.target.value)}
                  className="mt-1.5 h-10 text-base font-bold tabular-nums"
                />
              </label>
            ) : grantMode === 'ITEM' && isAdmin ? (
              <div className="flex flex-wrap items-end gap-3">
                <PetItemIcon itemId={petGrantItemId} size="lg" />
                <label className="min-w-[14rem] flex-1 text-xs font-semibold text-ink">
                  Vật phẩm Pet
                  <select
                    value={petGrantItemId}
                    onChange={(e) => setPetGrantItemId(e.target.value as PetInventoryItemId)}
                    className="mt-1.5 h-10 w-full rounded-xl border border-ink/15 bg-cream px-3 text-sm"
                  >
                    {PET_INVENTORY_ITEM_IDS.map((id) => (
                      <option key={id} value={id}>
                        {getPetItemLabel(id)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="w-24 text-xs font-semibold text-ink">
                  Số lượng
                  <Input
                    type="number"
                    min={1}
                    max={100}
                    value={petGrantQty}
                    onChange={(e) => setPetGrantQty(e.target.value)}
                    className="mt-1.5 h-10 text-center font-bold tabular-nums"
                  />
                </label>
              </div>
            ) : isAdmin ? (
              <label className="block max-w-md text-xs font-semibold text-ink">
                Chọn Skin Pet tặng vĩnh viễn
                <select
                  value={petGrantSkinId}
                  onChange={(e) => setPetGrantSkinId(e.target.value as PetSkinId)}
                  className="mt-1.5 h-10 w-full rounded-xl border border-ink/15 bg-cream px-3 text-sm"
                >
                  {PET_SKINS.filter((s) => s.id !== 'none').map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            <label className="block text-xs font-semibold text-ink">
              Lý do ghi nhận vào sổ cái
              <Input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="VD: Thưởng nóng hoàn thành thử thách tuần"
                className="mt-1.5 h-10"
              />
            </label>

            <Button
              type="button"
              className="h-10 px-5 py-0 text-xs"
              loading={adjustPoints.isPending || grantPetItem.isPending}
              disabled={!selectedStudentId}
              onClick={() => void submitGrant()}
            >
              <Gift className="size-4" /> Xác nhận thực hiện
            </Button>
          </Card>
        </div>
      ) : null}

      {/* TAB 4: SETTLEMENT HISTORY (Admin only) */}
      {tab === 'history' && isAdmin ? (
        <div className="space-y-4">
          <div className="inline-flex flex-wrap items-center rounded-full bg-paper-2 p-1">
            {(
              [
                ['ALL', 'Tất cả'],
                ['STUDY', 'BXH Học tập'],
                ['PET', 'BXH Pet'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={historyFilter === k}
                onClick={() => setHistoryFilter(k)}
                className={cn(
                  'h-8 rounded-full px-3.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                  historyFilter === k ? 'bg-cream text-ink shadow-xs' : 'text-ink-soft hover:text-ink',
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {combinedHistory.length === 0 ? (
            <Card className="p-8 text-center text-sm text-ink-soft">Chưa có lịch sử chốt kỳ nào.</Card>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-ink/12 bg-cream">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="border-b border-ink/10 bg-paper text-ink-soft">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Loại</th>
                    <th className="px-4 py-3 font-semibold">Kỳ / Phạm vi</th>
                    <th className="px-4 py-3 font-semibold">Người nhận giải Top 3</th>
                    <th className="px-4 py-3 text-right font-semibold">Ngày chốt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink/10">
                  {combinedHistory.map((row: HonorSettlementDto & { kind: 'STUDY' | 'PET' }) => (
                    <tr key={row.id}>
                      <td className="px-4 py-3">
                        <Badge tone={row.kind === 'PET' ? 'gold' : 'teal'}>
                          {row.kind === 'PET' ? 'Pet' : 'Học tập'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 font-medium text-ink">
                        <p>{row.className ? `Lớp ${row.className}` : 'Toàn Trung Tâm'}</p>
                        <p className="text-[11px] text-ink-soft">
                          {row.period === 'week' ? 'Tuần' : row.period === 'month' ? 'Tháng' : 'Năm'}
                          {row.scopeKey.includes('collector')
                            ? ' · Nhà sưu tập'
                            : row.scopeKey.includes('strongest')
                              ? ' · Pet mạnh nhất'
                              : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        {row.winners.length === 0 ? (
                          <span className="text-ink-soft">Không có thí sinh đạt ngưỡng</span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {row.winners.map((w) => (
                              <span
                                key={`${row.id}-${w.userId}`}
                                className="inline-flex items-center gap-1 rounded-full bg-paper px-2.5 py-1 text-[11px] font-medium text-ink"
                              >
                                <strong className="text-gold-deep">#{w.place}</strong> {w.name}
                                {w.points > 0 ? <span className="text-warn tabular-nums">+{w.points}đ</span> : null}
                                {w.frameId ? <span className="text-ink-soft">· {getFrameDef(w.frameId).name}</span> : null}
                                {w.itemId && (w.itemQty ?? 0) > 0 ? (
                                  <span className="text-ink-soft">
                                    · {w.itemQty}× {getPetItemLabel(w.itemId)}
                                  </span>
                                ) : null}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-ink-soft tabular-nums">
                        {new Date(row.settledAt).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {/* Study early-settle confirm modal */}
      {pendingStudySettle ? (
        <Modal
          onClose={() => setPendingStudySettle(null)}
          title="Xác nhận chốt thưởng BXH Học tập"
        >
          <p className="text-sm text-ink-soft">
            Chốt thưởng sớm cho <strong>{pendingStudySettle.label}</strong> (kỳ {pendingStudySettle.periodLabel})? Phần thưởng sẽ được trao ngay cho Top 3 hiện tại.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="paper" onClick={() => setPendingStudySettle(null)}>Hủy</Button>
            <Button variant="gold" loading={earlySettle.isPending} onClick={() => void confirmStudySettle()}>
              Xác nhận chốt
            </Button>
          </div>
        </Modal>
      ) : null}

      {/* Pet early-settle confirm modal */}
      {pendingPetSettle ? (
        <Modal
          onClose={() => setPendingPetSettle(null)}
          title="Xác nhận chốt thưởng BXH Pet"
        >
          <p className="text-sm text-ink-soft">
            Chốt thưởng cho <strong>{pendingPetSettle.label}</strong>? Mỗi kỳ chỉ chốt được đúng 1 lần, phần thưởng (Điểm + Vật phẩm Pet) sẽ cộng thẳng vào tài khoản Top 3.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="paper" onClick={() => setPendingPetSettle(null)}>Hủy</Button>
            <Button variant="gold" loading={settlePet.isPending} onClick={() => void confirmPetSettle()}>
              Xác nhận chốt Pet
            </Button>
          </div>
        </Modal>
      ) : null}
    </div>
  )
}
