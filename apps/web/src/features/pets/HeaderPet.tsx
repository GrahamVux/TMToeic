import { useAuth } from '@/app/AuthContext'
import { PetModelViewer } from '@/features/pets/PetModelViewer'
import { useHeaderPet } from '@/features/pets/pets.queries'
import { cn } from '@/lib/cn'
import { effectivePetDisplayStage, getPetSkinDef, getPetSpeciesDef } from '@toeic/shared'
import { Link, useLocation } from 'react-router-dom'

export function HeaderPet({ to, className }: { to: string; className?: string }) {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const canHavePet = user?.role === 'STUDENT' || user?.role === 'ADMIN'
  const inExamRoom = pathname.startsWith('/attempts/') && pathname.endsWith('/play')
  const { data } = useHeaderPet(canHavePet)
  const activePet = data?.activePet

  if (!canHavePet || inExamRoom || !activePet) return null

  const species = getPetSpeciesDef(activePet.speciesId)
  const shownStage = effectivePetDisplayStage(activePet.stage, activePet.displayStage)
  const stageDef = species.stages[shownStage - 1]
  const skin = getPetSkinDef(activePet.equippedSkinId)
  const displayName = activePet.nickname || stageDef.name
  const label = `${displayName} • Lv.${activePet.level} • Bậc ${activePet.stage}${skin.id !== 'none' ? ` • ${skin.name}` : ''}`

  return (
    <Link
      to={to}
      title={label}
      aria-label={`Pet đang trang bị: ${label}`}
      className={cn(
        'relative inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-gold/40 bg-cream transition hover:border-button focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
        className,
      )}
    >
      <PetModelViewer
        speciesId={activePet.speciesId}
        stage={shownStage}
        skinId={activePet.equippedSkinId}
        size="xs"
        interactive={false}
      />
    </Link>
  )
}
