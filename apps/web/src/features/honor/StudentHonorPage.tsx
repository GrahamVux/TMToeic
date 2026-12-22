import { useAuth } from '@/app/AuthContext'
import { PageLoading } from '@/components/ui/LoadingScreen'
import { QueryErrorRedirect } from '@/features/errors/ErrorPages'
import { HonorBentoView } from './HonorBoards'
import { useMyHonor } from './honor.queries'
import { useWardrobe } from './WardrobeContext'

export function StudentHonorPage() {
  const { user } = useAuth()
  const { openWardrobe } = useWardrobe()
  const { data, isPending, error } = useMyHonor()

  if (isPending) return <PageLoading message="Đang tải bảng xếp hạng…" />
  if (error || !data) return <QueryErrorRedirect error={error} />

  return (
    <HonorBentoView
      honor={data}
      userName={user?.fullName ?? ''}
      userAvatarUrl={user?.avatarUrl ?? null}
      onOpenWardrobe={(tab) => openWardrobe(tab)}
    />
  )
}
