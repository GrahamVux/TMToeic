import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { FrameWardrobeModal } from './FrameWardrobeModal'
import type { WardrobeTab } from './frame-wardrobe.utils'

type WardrobeContextValue = {
  openWardrobe: (tab?: WardrobeTab) => void
  closeWardrobe: () => void
}

const WardrobeContext = createContext<WardrobeContextValue | null>(null)

/** Centralizes a single FrameWardrobeModal instance per shell so Profile, Header, and pages open it immediately. */
export function WardrobeProvider({ children }: { children: ReactNode }) {
  const [activeTab, setActiveTab] = useState<WardrobeTab | null>(null)

  const openWardrobe = useCallback((tab: WardrobeTab = 'frames') => {
    setActiveTab(tab)
  }, [])

  const closeWardrobe = useCallback(() => {
    setActiveTab(null)
  }, [])

  const value = useMemo<WardrobeContextValue>(
    () => ({ openWardrobe, closeWardrobe }),
    [openWardrobe, closeWardrobe],
  )

  return (
    <WardrobeContext.Provider value={value}>
      {children}
      <FrameWardrobeModal open={activeTab !== null} initialTab={activeTab ?? 'frames'} onClose={closeWardrobe} />
    </WardrobeContext.Provider>
  )
}

export function useWardrobe() {
  const ctx = useContext(WardrobeContext)
  if (!ctx) throw new Error('WardrobeProvider missing')
  return ctx
}

export function useOptionalWardrobe() {
  return useContext(WardrobeContext)
}
