import { api } from '@/lib/api'
import type {
  AdminGrantPetItemInput,
  AdminPetQuestDto,
  AdminUpsertPetQuestInput,
  BuyPetShopInput,
  ClaimPetQuestInput,
  EquipPetInput,
  EquipPetSkinInput,
  EquipPetStageInput,
  EvolvePetInput,
  FeedPetInput,
  HatchIncubatorInput,
  HatchResultDto,
  PetStateDto,
  StartIncubateInput,
} from '@toeic/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

export const petKey = ['pets', 'me'] as const

export function usePetState(enabled = true) {
  return useQuery({
    queryKey: petKey,
    queryFn: () => api<PetStateDto>('/pets/me'),
    enabled,
    refetchOnMount: 'always',
  })
}

/** Fetches the equipped pet once per login session and keeps it cached in memory across route changes. */
export function useHeaderPet(enabled: boolean) {
  return useQuery({
    queryKey: petKey,
    queryFn: () => api<PetStateDto>('/pets/me'),
    enabled,
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
}

export function useStartIncubate() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: StartIncubateInput) => api<PetStateDto>('/pets/incubators/start', { method: 'POST', body }),
    onSuccess: (data) => qc.setQueryData(petKey, data),
  })
}

export function useHatchIncubator() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: HatchIncubatorInput) => api<HatchResultDto>('/pets/incubators/hatch', { method: 'POST', body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: petKey })
      void qc.invalidateQueries({ queryKey: ['me', 'honor'] })
    },
  })
}

export function useFeedPet() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: FeedPetInput) => api<PetStateDto>('/pets/feed', { method: 'POST', body }),
    onSuccess: (data) => {
      qc.setQueryData(petKey, data)
      void qc.invalidateQueries({ queryKey: ['me', 'honor'] })
    },
  })
}

export function useEvolvePet() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: EvolvePetInput) => api<PetStateDto>('/pets/evolve', { method: 'POST', body }),
    onSuccess: (data) => {
      qc.setQueryData(petKey, data)
      void qc.invalidateQueries({ queryKey: ['me', 'honor'] })
    },
  })
}

export function useSetActivePet() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: EquipPetInput) => api<PetStateDto>('/pets/active', { method: 'PATCH', body }),
    onSuccess: (data) => {
      qc.setQueryData(petKey, data)
      void qc.invalidateQueries({ queryKey: ['me', 'honor'] })
    },
  })
}

export function useEquipPetSkin() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: EquipPetSkinInput) => api<PetStateDto>('/pets/skin', { method: 'PATCH', body }),
    onSuccess: (data) => {
      qc.setQueryData(petKey, data)
      void qc.invalidateQueries({ queryKey: ['me', 'honor'] })
    },
  })
}

export function useSetPetDisplayStage() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: EquipPetStageInput) => api<PetStateDto>('/pets/stage', { method: 'PATCH', body }),
    onSuccess: (data) => {
      qc.setQueryData(petKey, data)
      void qc.invalidateQueries({ queryKey: ['me', 'honor'] })
    },
  })
}

export function useClaimPetQuest() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: ClaimPetQuestInput) => api<PetStateDto>('/pets/quests/claim', { method: 'POST', body }),
    onSuccess: (data) => {
      qc.setQueryData(petKey, data)
      void qc.invalidateQueries({ queryKey: ['me', 'rewards'] })
      void qc.invalidateQueries({ queryKey: ['me', 'dashboard'] })
      void qc.invalidateQueries({ queryKey: ['me', 'honor'] })
    },
  })
}

export function useBuyPetShop() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: BuyPetShopInput) => api<PetStateDto>('/pets/shop/buy', { method: 'POST', body }),
    onSuccess: (data) => {
      qc.setQueryData(petKey, data)
      void qc.invalidateQueries({ queryKey: ['account-avatar'] })
      void qc.invalidateQueries({ queryKey: ['me', 'rewards'] })
      void qc.invalidateQueries({ queryKey: ['me', 'honor'] })
      void qc.invalidateQueries({ queryKey: ['me', 'dashboard'] })
    },
  })
}

export function useAdminGrantPetItem() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: AdminGrantPetItemInput) =>
      api<{ ok: boolean; userId: string; fullName: string }>('/admin/pets/grant', { method: 'POST', body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: petKey })
      void qc.invalidateQueries({ queryKey: ['me', 'honor'] })
      void qc.invalidateQueries({ queryKey: ['reports', 'honor'] })
      void qc.invalidateQueries({ queryKey: ['users'] })
    },
  })
}

export const adminPetQuestsKey = ['admin', 'pets', 'quests'] as const

export function useAdminPetQuests(enabled = true) {
  return useQuery({
    queryKey: adminPetQuestsKey,
    queryFn: () => api<AdminPetQuestDto[]>('/admin/pets/quests'),
    enabled,
  })
}

export function useCreateAdminPetQuest() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: AdminUpsertPetQuestInput) =>
      api<AdminPetQuestDto>('/admin/pets/quests', { method: 'POST', body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: adminPetQuestsKey })
      void qc.invalidateQueries({ queryKey: petKey })
    },
  })
}

export function useUpdateAdminPetQuest() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: AdminUpsertPetQuestInput }) =>
      api<AdminPetQuestDto>(`/admin/pets/quests/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: adminPetQuestsKey })
      void qc.invalidateQueries({ queryKey: petKey })
    },
  })
}

export function useDeleteAdminPetQuest() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      api<void>(`/admin/pets/quests/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: adminPetQuestsKey })
      void qc.invalidateQueries({ queryKey: petKey })
    },
  })
}
