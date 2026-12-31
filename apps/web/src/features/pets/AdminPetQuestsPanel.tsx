import { Button } from '@/components/ui/Button'
import { CalendarDateTimePicker } from '@/components/ui/CalendarDateTimePicker'
import { Badge, Card, Input } from '@/components/ui/Primitives'
import { ApiError } from '@/lib/api'
import {
  PET_INVENTORY_ITEM_IDS,
  PET_QUEST_CYCLES,
  PET_QUEST_METRICS,
  PET_QUEST_METRIC_LABELS,
  getPetItemLabel,
  type AdminPetQuestDto,
  type AdminUpsertPetQuestInput,
  type PetInventoryItemId,
  type PetQuestCycle,
  type PetQuestMetric,
  type PetQuestReward,
} from '@toeic/shared'
import { Pencil, Plus, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import {
  useAdminPetQuests,
  useCreateAdminPetQuest,
  useDeleteAdminPetQuest,
  useUpdateAdminPetQuest,
} from './pets.queries'

function toLocalInput(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function cycleLabel(c: PetQuestCycle): string {
  if (c === 'DAILY') return 'Hằng ngày'
  if (c === 'WEEKLY') return 'Hằng tuần'
  return 'Sự kiện'
}

export function AdminPetQuestsPanel({ onNotice }: { onNotice: (msg: string, isError?: boolean) => void }) {
  const list = useAdminPetQuests(true)
  const create = useCreateAdminPetQuest()
  const update = useUpdateAdminPetQuest()
  const remove = useDeleteAdminPetQuest()

  const [editing, setEditing] = useState<AdminPetQuestDto | null>(null)
  const [formOpen, setFormOpen] = useState(false)

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [cycle, setCycle] = useState<PetQuestCycle>('DAILY')
  const [metric, setMetric] = useState<PetQuestMetric>('FLASHCARDS')
  const [target, setTarget] = useState(10)
  const [unitLabel, setUnitLabel] = useState('thẻ')
  const [enabled, setEnabled] = useState(true)
  const [rewardPetXp, setRewardPetXp] = useState(50)
  const [rewardPoints, setRewardPoints] = useState(0)
  const [rewards, setRewards] = useState<PetQuestReward[]>([])
  const [pickItem, setPickItem] = useState<PetInventoryItemId>('food-common')
  const [pickQty, setPickQty] = useState(1)
  const [startsAt, setStartsAt] = useState('')
  const [endsAt, setEndsAt] = useState('')
  const [formError, setFormError] = useState<string | null>(null)

  function openCreate() {
    setEditing(null)
    setTitle('')
    setDescription('')
    setCycle('EVENT')
    setMetric('CHECK_IN')
    setTarget(1)
    setUnitLabel('lượt')
    setEnabled(true)
    setRewardPetXp(80)
    setRewardPoints(20)
    setRewards([{ itemId: 'food-rare', quantity: 1 }])
    setStartsAt('')
    setEndsAt('')
    setFormError(null)
    setFormOpen(true)
  }

  function openEdit(q: AdminPetQuestDto) {
    setEditing(q)
    setTitle(q.title)
    setDescription(q.description)
    setCycle(q.cycle)
    setMetric(q.metric)
    setTarget(q.target)
    setUnitLabel(q.unitLabel)
    setEnabled(q.enabled)
    setRewardPetXp(q.rewardPetXp)
    setRewardPoints(q.rewardPoints)
    setRewards([...q.rewards])
    setStartsAt(toLocalInput(q.startsAt))
    setEndsAt(toLocalInput(q.endsAt))
    setFormError(null)
    setFormOpen(true)
  }

  function addRewardItem() {
    if (rewards.length >= 5) return
    setRewards((prev) => {
      const idx = prev.findIndex((r) => r.itemId === pickItem)
      if (idx >= 0) {
        return prev.map((r, i) => (i === idx ? { ...r, quantity: Math.min(50, r.quantity + pickQty) } : r))
      }
      return [...prev, { itemId: pickItem, quantity: Math.max(1, Math.min(50, pickQty)) }]
    })
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setFormError(null)
    const body: AdminUpsertPetQuestInput = {
      title: title.trim(),
      description: description.trim(),
      cycle,
      metric,
      target: metric === 'CHECK_IN' ? 1 : Math.max(1, Math.round(target)),
      unitLabel: unitLabel.trim() || 'lượt',
      enabled,
      rewards,
      rewardPetXp: Math.max(0, Math.round(rewardPetXp)),
      rewardPoints: Math.max(0, Math.round(rewardPoints)),
      startsAt: startsAt ? new Date(startsAt).toISOString() : null,
      endsAt: endsAt ? new Date(endsAt).toISOString() : null,
      sortOrder: editing?.sortOrder ?? 100,
    }
    if (body.title.length < 3) {
      setFormError('Tiêu đề tối thiểu 3 ký tự.')
      return
    }
    if (body.rewards.length === 0 && body.rewardPetXp <= 0 && body.rewardPoints <= 0) {
      setFormError('Cần ít nhất 1 phần thưởng (vật phẩm, EXP Pet hoặc Điểm thưởng).')
      return
    }
    try {
      if (editing) {
        await update.mutateAsync({ id: editing.id, body })
        onNotice(`Đã cập nhật nhiệm vụ "${body.title}".`)
      } else {
        await create.mutateAsync(body)
        onNotice(`Đã tạo nhiệm vụ mới "${body.title}".`)
      }
      setFormOpen(false)
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Không lưu được nhiệm vụ.')
    }
  }

  async function toggleEnabled(q: AdminPetQuestDto) {
    try {
      await update.mutateAsync({
        id: q.id,
        body: {
          title: q.title,
          description: q.description,
          cycle: q.cycle,
          metric: q.metric,
          target: q.target,
          unitLabel: q.unitLabel,
          enabled: !q.enabled,
          rewards: q.rewards,
          rewardPetXp: q.rewardPetXp,
          rewardPoints: q.rewardPoints,
          startsAt: q.startsAt,
          endsAt: q.endsAt,
          sortOrder: q.sortOrder,
        },
      })
      onNotice(!q.enabled ? `Đã bật "${q.title}".` : `Đã tạm tắt "${q.title}".`)
    } catch (err) {
      onNotice(err instanceof ApiError ? err.message : 'Không đổi được trạng thái.', true)
    }
  }

  async function handleDelete(q: AdminPetQuestDto) {
    try {
      await remove.mutateAsync(q.id)
      onNotice(`Đã xóa nhiệm vụ "${q.title}".`)
    } catch (err) {
      onNotice(err instanceof ApiError ? err.message : 'Không xóa được nhiệm vụ.', true)
    }
  }

  return (
    <Card className="border-button/35 bg-paper p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-ink">Quản lý nhiệm vụ Pet (Admin)</h3>
          <p className="text-xs text-ink-soft">
            Chỉnh sửa / bật tắt 5 nhiệm vụ mặc định hoặc tạo thêm nhiệm vụ Daily, Weekly và Sự kiện (có thưởng EXP Pet trực tiếp).
          </p>
        </div>
        <Button type="button" className="text-xs" onClick={openCreate}>
          <Plus className="size-4" /> Tạo nhiệm vụ mới
        </Button>
      </div>

      {formOpen ? (
        <form onSubmit={(e) => void submit(e)} className="rounded-xl border border-gold/35 bg-cream p-4 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-bold text-ink">{editing ? `Sửa: ${editing.title}` : 'Tạo nhiệm vụ mới'}</p>
            <button type="button" onClick={() => setFormOpen(false)} className="text-ink-soft hover:text-ink" aria-label="Đóng form">
              <X className="size-4" />
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink">Tiêu đề</label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="VD: Sự kiện Năm Mới 2027" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink">Mô tả ngắn</label>
              <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="VD: Điểm danh nhận quà đầu năm." />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink">Chu kỳ</label>
              <select
                value={cycle}
                onChange={(e) => setCycle(e.target.value as PetQuestCycle)}
                className="h-10 w-full rounded-xl border border-gold/35 bg-paper px-2.5 text-xs font-semibold"
              >
                {PET_QUEST_CYCLES.map((c) => (
                  <option key={c} value={c}>{cycleLabel(c)}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <label className="text-xs font-semibold text-ink">Mục tiêu đo tự động</label>
              <select
                value={metric}
                onChange={(e) => {
                  const m = e.target.value as PetQuestMetric
                  setMetric(m)
                  if (m === 'CHECK_IN') {
                    setTarget(1)
                    setUnitLabel('lượt')
                  }
                }}
                className="h-10 w-full rounded-xl border border-gold/35 bg-paper px-2.5 text-xs font-semibold"
              >
                {PET_QUEST_METRICS.map((m) => (
                  <option key={m} value={m}>{PET_QUEST_METRIC_LABELS[m]}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink">Số lượng</label>
                <Input
                  type="number"
                  min={1}
                  max={1000}
                  disabled={metric === 'CHECK_IN'}
                  value={metric === 'CHECK_IN' ? 1 : target}
                  onChange={(e) => setTarget(Number(e.target.value) || 1)}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink">Đơn vị</label>
                <Input value={unitLabel} onChange={(e) => setUnitLabel(e.target.value)} placeholder="thẻ" />
              </div>
            </div>
          </div>

          {cycle === 'EVENT' ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink">Bắt đầu (tùy chọn)</label>
                <CalendarDateTimePicker value={startsAt} onChange={setStartsAt} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink">Kết thúc (tùy chọn)</label>
                <CalendarDateTimePicker value={endsAt} onChange={setEndsAt} />
              </div>
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink">EXP Pet trực tiếp (0–2000)</label>
              <Input
                type="number"
                min={0}
                max={2000}
                value={rewardPetXp}
                onChange={(e) => setRewardPetXp(Number(e.target.value) || 0)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink">Điểm thưởng BXH (0–1000)</label>
              <Input
                type="number"
                min={0}
                max={1000}
                value={rewardPoints}
                onChange={(e) => setRewardPoints(Number(e.target.value) || 0)}
              />
            </div>
            <label className="flex items-end gap-2 pb-2 text-xs font-semibold text-ink">
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="size-4 accent-button" />
              Bật hiển thị cho học viên
            </label>
          </div>

          <div className="space-y-2 rounded-lg border border-gold/25 bg-paper p-3">
            <p className="text-xs font-semibold text-ink">Vật phẩm kèm theo (tối đa 5)</p>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={pickItem}
                onChange={(e) => setPickItem(e.target.value as PetInventoryItemId)}
                className="h-9 rounded-lg border border-gold/35 bg-cream px-2.5 text-xs"
              >
                {PET_INVENTORY_ITEM_IDS.map((id) => (
                  <option key={id} value={id}>{getPetItemLabel(id)}</option>
                ))}
              </select>
              <Input
                type="number"
                min={1}
                max={50}
                value={pickQty}
                onChange={(e) => setPickQty(Number(e.target.value) || 1)}
                className="h-9 w-20"
              />
              <Button type="button" variant="paper" className="h-9 text-xs" disabled={rewards.length >= 5} onClick={addRewardItem}>
                Thêm vật phẩm
              </Button>
            </div>
            {rewards.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {rewards.map((r) => (
                  <span key={r.itemId} className="inline-flex items-center gap-1 rounded-full border border-gold/35 bg-cream px-2.5 py-0.5 text-xs font-semibold">
                    +{r.quantity} {getPetItemLabel(r.itemId)}
                    <button
                      type="button"
                      onClick={() => setRewards((prev) => prev.filter((x) => x.itemId !== r.itemId))}
                      className="text-ink-soft hover:text-danger"
                      aria-label={`Bỏ ${getPetItemLabel(r.itemId)}`}
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
            ) : null}
          </div>

          {formError ? <p className="text-xs font-medium text-danger" role="alert">{formError}</p> : null}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="paper" className="text-xs" onClick={() => setFormOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" loading={create.isPending || update.isPending} className="text-xs">
              {editing ? 'Lưu thay đổi' : 'Tạo nhiệm vụ'}
            </Button>
          </div>
        </form>
      ) : null}

      <div className="divide-y divide-gold/20 rounded-xl border border-gold/25 bg-cream">
        {(list.data ?? []).map((q) => (
          <div key={q.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={q.cycle === 'DAILY' ? 'teal' : q.cycle === 'WEEKLY' ? 'gold' : 'warn'}>{cycleLabel(q.cycle)}</Badge>
                {q.isBuiltin ? <span className="rounded bg-paper-2 px-1.5 py-0.5 text-[10px] font-semibold text-ink-soft">Mặc định</span> : null}
                {!q.enabled ? <span className="rounded bg-danger-soft px-1.5 py-0.5 text-[10px] font-semibold text-danger">Đang tắt</span> : null}
                <span className="font-semibold text-ink">{q.title}</span>
              </div>
              <p className="text-ink-soft">
                {PET_QUEST_METRIC_LABELS[q.metric]} ({q.target} {q.unitLabel})
                {q.rewardPetXp > 0 ? ` • +${q.rewardPetXp} EXP Pet` : ''}
                {q.rewardPoints > 0 ? ` • +${q.rewardPoints} điểm` : ''}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button type="button" variant="paper" className="h-8 px-2.5 text-xs" onClick={() => void toggleEnabled(q)}>
                {q.enabled ? 'Tắt' : 'Bật'}
              </Button>
              <Button type="button" variant="paper" className="h-8 px-2 text-xs" onClick={() => openEdit(q)} aria-label={`Sửa ${q.title}`}>
                <Pencil className="size-3.5" />
              </Button>
              {!q.isBuiltin ? (
                <Button
                  type="button"
                  variant="paper"
                  className="h-8 px-2 text-xs text-danger"
                  onClick={() => void handleDelete(q)}
                  aria-label={`Xóa ${q.title}`}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              ) : null}
            </div>
          </div>
        ))}
        {list.isPending ? <p className="p-3 text-xs text-ink-soft">Đang tải danh sách nhiệm vụ…</p> : null}
      </div>
    </Card>
  )
}
