import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import {
  type RpmEmailDraft,
  type RpmEmailDraftContent,
  type RpmEmailDraftIdentity,
} from '@/features/patients/encounters/encounter-email-contract'
import { useRpmEmailDraftService } from '@/services/reading-services/rpm-email-draft-service'
import { useAuthStore } from '@/stores/auth-store'

export class RpmEmailDraftChangedError extends Error {}

export function useRpmEmailDraft(identity: RpmEmailDraftIdentity) {
  const userId = useAuthStore((state) => state.auth.user?.id)
  const queryClient = useQueryClient()
  const service = useRpmEmailDraftService()
  const queryKey = ['rpm-email-draft', userId, identity] as const
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => service.get(identity, signal),
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    retry: false,
  })
  const recordDraft = (draft: RpmEmailDraft) => {
    queryClient.setQueryData(queryKey, draft)
    return queryClient.invalidateQueries({ queryKey })
  }
  const save = useMutation({
    async mutationFn({
      content,
      existing,
    }: {
      content: RpmEmailDraftContent
      existing?: RpmEmailDraft
    }) {
      if (!existing) return service.create(identity, content)
      const latest = await service.get(identity)
      if (
        !latest ||
        latest.id !== existing.id ||
        latest.updatedAt !== existing.updatedAt ||
        latest.status !== 'DRAFT'
      ) {
        throw new RpmEmailDraftChangedError()
      }
      return service.update(identity, content)
    },
    onSuccess: recordDraft,
    onError: (error) => {
      if (
        error instanceof RpmEmailDraftChangedError ||
        (isAxiosError(error) && error.response?.status === 409)
      ) {
        return queryClient.invalidateQueries({ queryKey })
      }
    },
  })
  return { query, save, recordDraft }
}
