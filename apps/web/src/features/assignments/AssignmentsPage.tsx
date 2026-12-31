import { Button } from '@/components/ui/Button'
import { PageLoading } from '@/components/ui/LoadingScreen'
import { Badge, Card, ProgressBar } from '@/components/ui/Primitives'
import { QueryErrorRedirect } from '@/features/errors/ErrorPages'
import { partName } from '@/features/exams/exams.queries'
import { PetItemIcon } from '@/features/pets/PetItemIcon'
import { VOCAB_GAME_LABELS } from '@/features/study/vocab-game-mix'
import { getPetItemLabel, type AssignmentDto, type StudentAssignmentStatus } from '@toeic/shared'
import { Gamepad2, Gift } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAssignments, useStartAssignment } from './assignments.queries'

const TABS = [
  { id: 'all', label: 'Tất cả' },
  { id: 'open', label: 'Cần làm' },
  { id: 'done', label: 'Đã nộp' },
] as const

function tone(status: StudentAssignmentStatus): 'olive' | 'warn' | 'danger' | 'gold' {
  if (status === 'COMPLETED') return 'olive'
  if (status === 'OVERDUE') return 'danger'
  if (status === 'IN_PROGRESS') return 'warn'
  return 'gold'
}

function label(status: StudentAssignmentStatus) {
  if (status === 'COMPLETED') return 'Đã nộp'
  if (status === 'OVERDUE') return 'Quá hạn'
  if (status === 'IN_PROGRESS') return 'Đang làm'
  return 'Chưa làm'
}

function dueText(iso: string | null) {
  if (!iso) return 'Không hạn nộp'
  const d = new Date(iso)
  return `Hạn ${d.toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}`
}

export function AssignmentsPage() {
  const { data, isPending, error } = useAssignments()
  const start = useStartAssignment()
  const navigate = useNavigate()
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('all')
  const [startingId, setStartingId] = useState<string | null>(null)

  const items = useMemo(() => {
    const list = data ?? []
    if (tab === 'done') return list.filter((a) => a.myProgress?.status === 'COMPLETED')
    if (tab === 'open') return list.filter((a) => a.myProgress?.status !== 'COMPLETED')
    return list
  }, [data, tab])

  async function begin(a: AssignmentDto) {
    if (a.kind === 'VOCAB_GAME' && a.vocabGame) {
      const q = new URLSearchParams({
        source: 'catalog',
        set: a.vocabGame.vocabSetId,
        unit: String(a.vocabGame.unitIndex),
        game: a.vocabGame.gameKind,
        assignmentId: a.id,
      })
      navigate(`/study/games?${q.toString()}`)
      return
    }
    if (startingId !== null) return
    setStartingId(a.id)
    const progress = a.myProgress
    if (progress?.status === 'COMPLETED' && progress.attemptId) {
      navigate(`/attempts/${progress.attemptId}/result`)
      return
    }
    if (progress?.status === 'IN_PROGRESS' && progress.attemptId) {
      navigate(`/attempts/${progress.attemptId}/play`)
      return
    }
    try {
      const attempt = await start.mutateAsync(a.id)
      navigate(`/attempts/${attempt.id}/play`)
    } catch {
      setStartingId(null)
    }
  }

  if (isPending) return <PageLoading message="Đang tải bài tập…" />
  if (error) return <QueryErrorRedirect error={error} />

  return (
    <div className="space-y-6">
      <header>
        <h1 className="serif text-3xl sm:text-4xl">Bài tập Thầy giao</h1>
        <p className="mt-2 text-sm text-ink-soft">Làm đúng part được giao, nộp trước hạn. Kết quả vào tiến độ lớp.</p>
      </header>
      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={tab === t.id}
            className={`min-h-11 rounded-full px-4 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50 focus-visible:ring-offset-2 focus-visible:ring-offset-paper ${tab === t.id ? 'bg-button text-button-ink' : 'bg-paper-2 text-ink hover:bg-button-soft'}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
            {t.id === 'all' ? ` (${data?.length ?? 0})` : ''}
          </button>
        ))}
      </div>
      {start.error ? (
        <p className="rounded-xl border border-danger/25 bg-danger-soft p-3 text-sm text-danger" role="alert">
          Không bắt đầu được bài tập. Kiểm tra hạn nộp hoặc liên hệ Thầy Minh.
        </p>
      ) : null}
      {items.length === 0 ? (
        <Card className="p-6 text-sm text-ink-soft">Chưa có bài tập trong mục này.</Card>
      ) : (
        <div className="space-y-4">
          {items.map((a) => {
            const st = a.myProgress?.status ?? 'ASSIGNED'
            const isGame = a.kind === 'VOCAB_GAME' && Boolean(a.vocabGame)
            const total = a.myProgress?.totalQuestions ?? a.parts.reduce((s, p) => s + p.questionCount, 0)
            const answered = a.myProgress?.answeredCount ?? 0
            const pct = st === 'COMPLETED' ? 100 : total ? Math.round((answered / total) * 100) : 0
            const reward = a.reward ?? null
            return (
              <Card key={a.id} className="p-6">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={tone(st)}>{label(st)}</Badge>
                  {isGame && a.vocabGame ? (
                    <Badge tone="teal">
                      <Gamepad2 className="mr-1 inline size-3" /> {VOCAB_GAME_LABELS[a.vocabGame.gameKind]}
                    </Badge>
                  ) : null}
                </div>
                <h2 className="mt-3 text-xl font-semibold">{a.title}</h2>
                <p className="mt-1 text-sm text-ink-soft">
                  {isGame && a.vocabGame
                    ? `${a.vocabGame.vocabSetTitle} · Unit ${a.vocabGame.unitIndex} • ${a.vocabGame.wordCount} từ${
                        st === 'COMPLETED' && a.myProgress?.score !== null && a.myProgress?.score !== undefined
                          ? ` • Điểm cao nhất: ${a.myProgress.score}/${total}`
                          : ''
                      }`
                    : `${a.examTitle} • ${a.parts.map((p) => partName(p.code).split(' — ')[0]).join(', ')} • ${total} câu • ${Math.round(a.durationSeconds / 60)} phút`}
                </p>
                {reward && (reward.rewardPoints > 0 || (reward.foodId && reward.foodQty > 0)) ? (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs font-semibold">
                    <span className="inline-flex items-center gap-1 text-gold-deep">
                      <Gift className="size-3.5" /> Thưởng:
                    </span>
                    {reward.rewardPoints > 0 ? (
                      <span className="rounded-full border border-warn/35 bg-warn-soft px-2.5 py-0.5 text-warn">
                        +{reward.rewardPoints} điểm
                      </span>
                    ) : null}
                    {reward.foodId && reward.foodQty > 0 ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-gold/35 bg-paper-2 px-2.5 py-0.5 text-ink">
                        <PetItemIcon itemId={reward.foodId} size="xs" className="size-4" />
                        +{reward.foodQty} {getPetItemLabel(reward.foodId)}
                      </span>
                    ) : null}
                  </div>
                ) : null}
                {a.description ? <p className="mt-2 text-sm leading-6 text-ink-soft">{a.description}</p> : null}
                <p className="mt-3 text-sm font-medium">{dueText(a.dueAt)}</p>
                <ProgressBar className="mt-2" value={pct} />
                <Button
                  className="mt-4"
                  variant={isGame && st === 'COMPLETED' ? 'paper' : 'navy'}
                  loading={startingId === a.id}
                  disabled={!isGame && (startingId !== null || start.isPending || st === 'OVERDUE') || (isGame && st === 'OVERDUE')}
                  onClick={() => void begin(a)}
                >
                  {isGame
                    ? st === 'COMPLETED'
                      ? 'Chơi lại'
                      : st === 'OVERDUE'
                        ? 'Đã hết hạn'
                        : 'Chơi ngay'
                    : startingId === a.id
                      ? 'Đang mở…'
                      : st === 'COMPLETED'
                        ? 'Xem kết quả'
                        : st === 'IN_PROGRESS'
                          ? 'Làm tiếp'
                          : st === 'OVERDUE'
                            ? 'Đã hết hạn'
                            : 'Bắt đầu làm'}
                </Button>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
