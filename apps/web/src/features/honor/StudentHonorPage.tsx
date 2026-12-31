import { useAuth } from '@/app/AuthContext'
import { PageLoading } from '@/components/ui/LoadingScreen'
import { QueryErrorRedirect } from '@/features/errors/ErrorPages'
import { cn } from '@/lib/cn'
import { Sparkles, Trophy } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { HonorBentoView } from './HonorBoards'
import { StudentPetHonorView } from './PetHonorBoards'
import { useMyHonor, useMyPetHonor } from './honor.queries'
import { useWardrobe } from './WardrobeContext'

export function StudentHonorPage() {
  const { user } = useAuth()
  const { openWardrobe } = useWardrobe()
  const [params, setParams] = useSearchParams()
  const boardTab = params.get('board') === 'pets' ? 'pets' : 'study'

  const honor = useMyHonor()
  const petHonor = useMyPetHonor(boardTab === 'pets')

  function switchBoard(next: 'study' | 'pets') {
    const p = new URLSearchParams(params)
    if (next === 'study') p.delete('board')
    else p.set('board', 'pets')
    setParams(p, { replace: true })
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2 border-b border-ink/10 pb-3">
        <button
          type="button"
          aria-pressed={boardTab === 'study'}
          onClick={() => switchBoard('study')}
          className={cn(
            'inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
            boardTab === 'study' ? 'bg-button text-button-ink' : 'bg-paper-2 text-ink-soft hover:bg-button-soft',
          )}
        >
          <Trophy className="size-4" /> BXH Học tập
        </button>
        <button
          type="button"
          aria-pressed={boardTab === 'pets'}
          onClick={() => switchBoard('pets')}
          className={cn(
            'inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
            boardTab === 'pets' ? 'bg-button text-button-ink' : 'bg-paper-2 text-ink-soft hover:bg-button-soft',
          )}
        >
          <Sparkles className="size-4" /> BXH Pet
        </button>
      </div>

      {boardTab === 'study' ? (
        honor.isPending ? (
          <PageLoading message="Đang tải bảng xếp hạng…" />
        ) : honor.error || !honor.data ? (
          <QueryErrorRedirect error={honor.error} />
        ) : (
          <HonorBentoView
            honor={honor.data}
            userName={user?.fullName ?? ''}
            userAvatarUrl={user?.avatarUrl ?? null}
            onOpenWardrobe={(tab) => openWardrobe(tab)}
          />
        )
      ) : petHonor.isPending ? (
        <PageLoading message="Đang tải bảng xếp hạng Pet…" />
      ) : petHonor.error || !petHonor.data ? (
        <QueryErrorRedirect error={petHonor.error} />
      ) : (
        <StudentPetHonorView board={petHonor.data} />
      )}
    </div>
  )
}
