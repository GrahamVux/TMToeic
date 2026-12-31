import { api } from '@/lib/api'
import type {
  AccountFrameDto,
  AccountRewardsDto,
  AdjustUserPointsInput,
  EarlySettleHonorInput,
  EarlySettlePetHonorInput,
  HonorBoardDto,
  HonorRewardConfig,
  HonorSettlementDto,
  PetHonorBoardDto,
  StaffHonorDto,
  StaffPetHonorDto,
} from '@toeic/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

export function useMyHonor() {
  return useQuery({
    queryKey: ['me', 'honor'],
    queryFn: () => api<HonorBoardDto>('/me/honor'),
    refetchOnMount: 'always',
  })
}

export function useMyPetHonor(enabled = true) {
  return useQuery({
    queryKey: ['me', 'honor', 'pets'],
    queryFn: () => api<PetHonorBoardDto>('/me/honor/pets'),
    enabled,
    refetchOnMount: 'always',
  })
}

export function useStaffPetHonor(enabled = true) {
  return useQuery({
    queryKey: ['reports', 'honor', 'pets'],
    queryFn: () => api<StaffPetHonorDto>('/reports/honor/pets'),
    enabled,
    refetchOnMount: 'always',
  })
}

export function useSettlePetHonor() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: EarlySettlePetHonorInput) =>
      api<HonorSettlementDto>('/reports/honor/pets/settle', { method: 'POST', body: input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['reports', 'honor'] })
      void qc.invalidateQueries({ queryKey: ['me', 'honor'] })
      void qc.invalidateQueries({ queryKey: ['pets', 'me'] })
      void qc.invalidateQueries({ queryKey: ['me', 'rewards'] })
      void qc.invalidateQueries({ queryKey: ['users'] })
    },
  })
}

export function useMyRewards(enabled = true) {
  return useQuery({
    queryKey: ['me', 'rewards'],
    queryFn: () => api<AccountRewardsDto>('/me/rewards'),
    enabled,
    refetchOnMount: 'always',
  })
}

export function useEquipFrame() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (frameId: string) => api<AccountFrameDto>('/me/avatar-frame', { method: 'PUT', body: { frameId } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['me', 'rewards'] })
      void qc.invalidateQueries({ queryKey: ['me', 'honor'] })
      void qc.invalidateQueries({ queryKey: ['me', 'dashboard'] })
      void qc.invalidateQueries({ queryKey: ['reports', 'honor'] })
    },
  })
}

export function useUpdateHonorConfig() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (config: HonorRewardConfig) => api<HonorRewardConfig>('/reports/honor/config', { method: 'PUT', body: config }),
    onSuccess: (updated) => {
      qc.setQueryData<StaffHonorDto>(['reports', 'honor'], (old) => (old ? { ...old, rewardConfig: updated } : old))
      void qc.invalidateQueries({ queryKey: ['reports', 'honor'] })
      void qc.invalidateQueries({ queryKey: ['me', 'honor'] })
    },
  })
}

export function useAdjustPoints() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: AdjustUserPointsInput) =>
      api<{ userId: string; rewardPoints: number }>('/reports/honor/points', { method: 'POST', body: input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['users'] })
      void qc.invalidateQueries({ queryKey: ['reports', 'honor'] })
    },
  })
}

export function useEarlySettle() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: EarlySettleHonorInput) =>
      api<HonorSettlementDto>('/reports/honor/settle', { method: 'POST', body: input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['reports', 'honor'] })
      void qc.invalidateQueries({ queryKey: ['me', 'honor'] })
      void qc.invalidateQueries({ queryKey: ['users'] })
    },
  })
}
