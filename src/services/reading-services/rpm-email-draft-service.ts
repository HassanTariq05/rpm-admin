import { isAxiosError, type AxiosInstance } from 'axios'
import { useApiClient } from '@/lib/axios'
import {
  rpmEmailDraft,
  rpmEmailDraftLookup,
  rpmEmailDraftPath,
  type RpmEmailDraft,
  type RpmEmailDraftContent,
  type RpmEmailDraftIdentity,
} from '@/features/patients/encounters/encounter-email-contract'

export function createRpmEmailDraftService(client: AxiosInstance) {
  const config = { timeout: 20_000, withCredentials: false }
  function matchDraft(draft: RpmEmailDraft, identity: RpmEmailDraftIdentity) {
    if (
      draft.patientId !== identity.patientId ||
      draft.clinicalNoteId !== identity.clinicalNoteId ||
      draft.type !== identity.type
    ) {
      throw new Error('Unexpected RPM email draft')
    }
    return draft
  }
  return {
    async get(identity: RpmEmailDraftIdentity, signal?: AbortSignal) {
      try {
        const response = await client.get(rpmEmailDraftPath, {
          ...config,
          params: identity,
          signal,
        })
        const draft = rpmEmailDraftLookup.parse(response.data)
        return draft && matchDraft(draft, identity)
      } catch (error) {
        if (isAxiosError(error) && error.response?.status === 404) return null
        throw error
      }
    },
    async create(identity: RpmEmailDraftIdentity, content: RpmEmailDraftContent) {
      const response = await client.post(rpmEmailDraftPath, { ...identity, ...content }, config)
      return matchDraft(rpmEmailDraft.parse(response.data), identity)
    },
    async update(identity: RpmEmailDraftIdentity, content: RpmEmailDraftContent) {
      const response = await client.put(rpmEmailDraftPath, { ...identity, ...content }, config)
      return matchDraft(rpmEmailDraft.parse(response.data), identity)
    },
  }
}

export function useRpmEmailDraftService() {
  return createRpmEmailDraftService(useApiClient())
}
