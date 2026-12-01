import type { AxiosInstance } from 'axios'
import { z } from 'zod'
import { useApiClient } from '@/lib/axios'
import { env } from '@/lib/env'

const activityPage = z.object({
  activities: z.array(
    z.object({
      id: z.string(),
      source: z.string(),
      action: z.string(),
      summary: z.string(),
      createdAt: z.string(),
    }),
  ),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  total: z.number().int().nonnegative(),
})

export function createPatientActivityService(client: AxiosInstance, baseURL = env.apiBaseUrl) {
  return {
    async list(
      params: { patientId: string; organisationId?: string; page: number },
      signal?: AbortSignal,
    ) {
      const { data } = await client.get<unknown>('/core/activity', {
        baseURL,
        params,
        signal,
        timeout: 20_000,
        withCredentials: false,
      })
      return activityPage.parse(data)
    },
  }
}

export function usePatientActivityService() {
  return createPatientActivityService(useApiClient())
}
