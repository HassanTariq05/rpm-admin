import type { AxiosInstance } from 'axios'
import { z } from 'zod'
import { useApiClient } from '@/lib/axios'

export const soapSections = ['subjective', 'objective', 'assessment', 'plan'] as const
export type SoapSection = (typeof soapSections)[number]
export type InputSource = 'MANUAL' | 'AI' | 'DICTATION'

export const rpmNoteSchema = z.object({
  id: z.string().min(1),
  patientId: z.string().min(1),
  organisationId: z.string().min(1),
  providerId: z.string().nullish(),
  providerName: z.string().nullish(),
  encounterDate: z.iso.datetime({ offset: true }),
  status: z.enum(['DRAFT', 'IN_PROGRESS', 'COMPLETED', 'SIGNED', 'AMENDED']),
  signedAt: z.string().nullish(),
  totalDurationSeconds: z.number().nonnegative().optional(),
})

const rows = z.array(z.record(z.string(), z.unknown())).optional()
export const rpmNoteSectionSchema = z.object({
  sectionType: z
    .string()
    .transform((value) => value.toLowerCase())
    .pipe(z.enum(soapSections)),
  content: z.string().nullish(),
  inputSource: z.enum(['MANUAL', 'AI', 'DICTATION']).nullish(),
})
const aggregateSchema = rpmNoteSchema.extend({
  sections: z.array(rpmNoteSectionSchema).optional(),
  diagnoses: rows,
  treatmentPlans: rows,
  followups: rows,
  readings: rows,
  timeEntries: rows,
  timeSummary: z.record(z.string(), z.unknown()).nullish(),
  signatures: rows,
})

export type RpmNote = z.infer<typeof rpmNoteSchema>
export type RpmNoteDetail = z.infer<typeof aggregateSchema>

const catalogSchema = z.object({
  codes: z.array(z.object({ code: z.string(), description: z.string() })),
  total: z.number().nonnegative(),
})
export type EncounterDiagnosis = z.infer<typeof catalogSchema>['codes'][number]

export function createRpmNoteService(client: AxiosInstance) {
  const collection = '/emr/rpm/notes'
  const notePath = (id: string) => `${collection}/${encodeURIComponent(id)}`
  const config = { timeout: 20_000, withCredentials: false }
  async function postNote(id: string, action: string, body?: object) {
    return rpmNoteSchema.parse((await client.post(`${notePath(id)}/${action}`, body, config)).data)
  }

  return {
    list: async (patientId: string, signal?: AbortSignal) =>
      z.object({ notes: z.array(rpmNoteSchema) }).parse(
        (
          await client.get(`/emr/rpm/patients/${encodeURIComponent(patientId)}/notes`, {
            ...config,
            signal,
          })
        ).data,
      ).notes,
    get: async (id: string, signal?: AbortSignal) =>
      aggregateSchema.parse((await client.get(notePath(id), { ...config, signal })).data),
    create: async (body: { patientId: string; providerId?: string; encounterDate: string }) =>
      rpmNoteSchema.parse((await client.post(collection, body, config)).data),
    saveSection: async (
      id: string,
      section: SoapSection,
      content: string,
      inputSource: InputSource,
    ) => {
      await client.put(`${notePath(id)}/sections/${section}`, { content, inputSource }, config)
    },
    complete: (id: string) => postNote(id, 'complete'),
    deleteDraft: async (id: string) => {
      await client.delete(notePath(id), config)
    },
    sign: (id: string) => postNote(id, 'sign', { signatureType: 'ELECTRONIC' }),
    amend: (id: string, changeReason: string) => postNote(id, 'amend', { changeReason }),
    searchDiagnoses: async (q: string, page: number, signal?: AbortSignal) =>
      catalogSchema.parse(
        (
          await client.get('/emr/rpm/icd10/search', {
            ...config,
            signal,
            params: { q, page, pageSize: 12 },
          })
        ).data,
      ),
    attach: async (id: string, readingIds: number[]) => {
      await client.post(`${notePath(id)}/readings`, { readingIds }, config)
    },
    startTimer: async (id: string) => {
      await client.post(`${notePath(id)}/time-entries/start`, undefined, config)
    },
    timeSummary: async (id: string, signal?: AbortSignal) =>
      z
        .record(z.string(), z.unknown())
        .parse((await client.get(`${notePath(id)}/time-summary`, { ...config, signal })).data),
  }
}

export const useRpmNoteService = () => createRpmNoteService(useApiClient())
export type RpmNoteService = ReturnType<typeof createRpmNoteService>
