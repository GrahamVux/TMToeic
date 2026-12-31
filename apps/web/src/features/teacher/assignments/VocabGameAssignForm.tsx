import { Button } from '@/components/ui/Button'
import { CalendarDateTimePicker } from '@/components/ui/CalendarDateTimePicker'
import { Card, Input } from '@/components/ui/Primitives'
import { useCreateVocabGameAssignment } from '@/features/assignments/assignments.queries'
import { useVocabCourse } from '@/features/study/study.queries'
import { VOCAB_GAME_LABELS } from '@/features/study/vocab-game-mix'
import { useClasses } from '@/features/teacher/users/users.queries'
import { ApiError } from '@/lib/api'
import {
  PET_FOODS,
  UNASSIGNED_VOCAB_SET,
  VOCAB_GAME_KINDS,
  type PetFoodId,
  type VocabGameKind,
} from '@toeic/shared'
import { useEffect, useState } from 'react'
import { toLocalDateTimeInput } from './assignment-management'
import { AssignmentRecipientsPicker } from './AssignmentRecipientsPicker'
import { toRecipientPayload, validateRecipients, type AssignmentRecipientsValue } from './assignment-recipients'

export function VocabGameAssignForm({ onAssigned }: { onAssigned: () => void }) {
  const course = useVocabCourse()
  const classesQuery = useClasses()
  const create = useCreateVocabGameAssignment()

  const sets = (course.data?.sets ?? []).filter((s) => s.id !== UNASSIGNED_VOCAB_SET)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [vocabSetId, setVocabSetId] = useState('')
  const [unitIndex, setUnitIndex] = useState(1)
  const [gameKind, setGameKind] = useState<VocabGameKind>('MIX')
  const [dueAt, setDueAt] = useState(() => toLocalDateTimeInput(new Date(Date.now() + 3 * 86_400_000)))
  const [rewardPoints, setRewardPoints] = useState(0)
  const [foodId, setFoodId] = useState<PetFoodId | ''>('')
  const [foodQty, setFoodQty] = useState(1)
  const [recipients, setRecipients] = useState<AssignmentRecipientsValue>({ mode: 'classes', classIds: [], studentIds: [] })
  const [error, setError] = useState<string | null>(null)

  const selectedSet = sets.find((s) => s.id === vocabSetId) ?? sets[0]
  const units = selectedSet?.units ?? []

  useEffect(() => {
    if (!vocabSetId && selectedSet) setVocabSetId(selectedSet.id)
  }, [vocabSetId, selectedSet])

  useEffect(() => {
    if (selectedSet && !units.some((u) => u.index === unitIndex)) {
      setUnitIndex(units[0]?.index ?? 1)
    }
  }, [selectedSet, units, unitIndex])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!selectedSet) {
      setError('Chưa có bộ từ vựng khả dụng để giao.')
      return
    }
    const cleanTitle = title.trim() || `Game ${VOCAB_GAME_LABELS[gameKind]} · ${selectedSet.title} Unit ${unitIndex}`
    if (cleanTitle.length < 3) {
      setError('Tiêu đề tối thiểu 3 ký tự.')
      return
    }
    const recErr = validateRecipients(recipients, classesQuery.data ?? [])
    if (recErr) {
      setError(recErr)
      return
    }
    const dueIso = dueAt ? new Date(dueAt).toISOString() : undefined
    try {
      await create.mutateAsync({
        title: cleanTitle,
        description: description.trim() || undefined,
        vocabSetId: selectedSet.id,
        unitIndex,
        gameKind,
        dueAt: dueIso,
        publish: true,
        rewardPoints: Math.max(0, Math.min(500, Math.round(rewardPoints))),
        foodId: foodId || null,
        foodQty: foodId ? Math.max(1, Math.min(50, Math.round(foodQty))) : undefined,
        ...toRecipientPayload(recipients),
      })
      onAssigned()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không giao được bài tập trò chơi.')
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="grid gap-5 lg:grid-cols-2">
      <Card className="space-y-4 p-5">
        <h2 className="serif text-2xl">1. Chọn bộ từ &amp; trò chơi</h2>
        {course.isPending ? (
          <p className="text-sm text-ink-soft">Đang tải danh sách bộ từ…</p>
        ) : sets.length === 0 ? (
          <p className="text-sm text-danger">Chưa có bộ từ vựng nào trong hệ thống.</p>
        ) : (
          <>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-ink" htmlFor="game-assign-set">
                Bộ từ vựng
              </label>
              <select
                id="game-assign-set"
                value={selectedSet?.id ?? ''}
                onChange={(e) => setVocabSetId(e.target.value)}
                className="h-10 w-full rounded-xl border border-gold/35 bg-cream px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
              >
                {sets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.topic})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-ink" htmlFor="game-assign-unit">
                  Unit
                </label>
                <select
                  id="game-assign-unit"
                  value={unitIndex}
                  onChange={(e) => setUnitIndex(Number(e.target.value))}
                  className="h-10 w-full rounded-xl border border-gold/35 bg-cream px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
                >
                  {units.map((u) => (
                    <option key={u.index} value={u.index}>
                      Unit {u.index} ({u.wordCount} từ)
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-ink" htmlFor="game-assign-kind">
                  Chế độ chơi
                </label>
                <select
                  id="game-assign-kind"
                  value={gameKind}
                  onChange={(e) => setGameKind(e.target.value as VocabGameKind)}
                  className="h-10 w-full rounded-xl border border-gold/35 bg-cream px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
                >
                  {VOCAB_GAME_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {VOCAB_GAME_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </>
        )}

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-ink" htmlFor="game-assign-title">
            Tiêu đề bài tập (để trống để tự đặt)
          </label>
          <Input
            id="game-assign-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              selectedSet ? `Game ${VOCAB_GAME_LABELS[gameKind]} · ${selectedSet.title} Unit ${unitIndex}` : 'VD: Ôn từ Unit 1'
            }
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-ink" htmlFor="game-assign-desc">
            Ghi chú cho học viên (tùy chọn)
          </label>
          <textarea
            id="game-assign-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="VD: Chơi hết 1 ván trước hạn nộp để nhận thưởng."
            className="w-full rounded-xl border border-gold/35 bg-cream px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
          />
        </div>
      </Card>

      <Card className="space-y-4 p-5">
        <h2 className="serif text-2xl">2. Phần thưởng &amp; người nhận</h2>

        <div className="rounded-xl border border-gold/30 bg-paper p-3.5 space-y-3">
          <p className="text-xs font-bold text-ink">Phần thưởng hoàn thành lần đầu (tùy chọn)</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <label className="block text-xs text-ink-soft" htmlFor="game-reward-pts">
                Điểm thưởng (0–500)
              </label>
              <Input
                id="game-reward-pts"
                type="number"
                min={0}
                max={500}
                value={rewardPoints}
                onChange={(e) => setRewardPoints(Number(e.target.value) || 0)}
              />
            </div>
            <div className="space-y-1 sm:col-span-1">
              <label className="block text-xs text-ink-soft" htmlFor="game-reward-food">
                Thức ăn thú
              </label>
              <select
                id="game-reward-food"
                value={foodId}
                onChange={(e) => setFoodId(e.target.value as PetFoodId | '')}
                className="h-10 w-full rounded-xl border border-gold/35 bg-cream px-2.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
              >
                <option value="">Không kèm</option>
                {PET_FOODS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} (+{f.xp} EXP)
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-xs text-ink-soft" htmlFor="game-reward-qty">
                Số lượng
              </label>
              <Input
                id="game-reward-qty"
                type="number"
                min={1}
                max={50}
                disabled={!foodId}
                value={foodQty}
                onChange={(e) => setFoodQty(Number(e.target.value) || 1)}
              />
            </div>
          </div>
          <p className="text-[11px] text-ink-soft">
            Chỉ cần hoàn thành 1 ván là tính nộp bài. Thưởng cấp đúng 1 lần khi học viên hoàn thành lần đầu.
          </p>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-ink" htmlFor="game-assign-due">
            Hạn nộp
          </label>
          <CalendarDateTimePicker id="game-assign-due" value={dueAt} onChange={setDueAt} />
        </div>

        <AssignmentRecipientsPicker value={recipients} onChange={setRecipients} />

        {error ? (
          <p className="rounded-xl border border-danger/25 bg-danger-soft px-3 py-2 text-xs text-danger" role="alert">
            {error}
          </p>
        ) : null}

        <div className="flex justify-end">
          <Button type="submit" loading={create.isPending} disabled={sets.length === 0 || create.isPending}>
            {create.isPending ? 'Đang giao…' : 'Giao bài trò chơi'}
          </Button>
        </div>
      </Card>
    </form>
  )
}
