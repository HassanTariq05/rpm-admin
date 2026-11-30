import { z } from 'zod'
import { isAxiosError, type AxiosInstance } from 'axios'
import { useApiClient } from '@/lib/axios'
import { env } from '@/lib/env'

const text = z.string().nullish()
export const patientRecordSchema = z
  .object({
    id: z.string().uuid(),
    nationalId: text,
    mrn: text,
    firstName: text,
    middleName: text,
    lastName: text,
    nameSuffix: text,
    dob: text,
    gender: text,
    genderIdentity: text,
    preferredLang: text,
    ethnicity: text,
    race: text,
    otherDemographics: text,
    ssn: text,
    height: z.number().nullish(),
    weight: z.number().nullish(),
    phone: text,
    email: text,
    address: text,
    addressUnitNo: text,
    bloodGroup: text,
    allergies: text,
    notes: text,
    initialBMI: z.number().nullish(),
    externalId: text,
    organisationId: z.string().uuid().nullish(),
    isActive: z.boolean(),
    createdAt: text,
    updatedAt: text,
  })
  .passthrough()
  .transform((record): typeof record => {
    const legacyLanguage = record.preferredLanguage
    const legacySuffix = record.suffix
    return {
      ...record,
      ...(record.preferredLang === undefined &&
        (typeof legacyLanguage === 'string' || legacyLanguage === null) && {
          preferredLang: legacyLanguage,
        }),
      ...(record.nameSuffix === undefined &&
        (typeof legacySuffix === 'string' || legacySuffix === null) && {
          nameSuffix: legacySuffix,
        }),
    }
  })
export type PatientRecord = z.infer<typeof patientRecordSchema>
export interface PatientWrite {
  nationalId?: string | null
  mrn?: string | null
  firstName?: string | null
  middleName?: string | null
  lastName?: string | null
  nameSuffix?: string | null
  dob?: string | null
  gender?: string | null
  genderIdentity?: string | null
  preferredLang?: string | null
  ethnicity?: string | null
  race?: string | null
  otherDemographics?: string | null
  ssn?: string | null
  height?: number | null
  weight?: number | null
  phone?: string | null
  email?: string | null
  address?: string | null
  addressUnitNo?: string | null
  bloodGroup?: string | null
  allergies?: string | null
  notes?: string | null
  initialBMI?: number | null
  externalId?: string | null
  organisationId?: string | null
  isActive?: boolean
}
export interface PatientFilters {
  mrn?: string
  nationalId?: string
  email?: string
  externalId?: string
  gender?: string
  isActive?: boolean
  organisationId?: string
}
export class PatientResponseError extends Error {
  constructor() {
    super('The patient service returned an unexpected response. Please try again.')
    this.name = 'PatientResponseError'
  }
}
function parse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data)
  if (!result.success) throw new PatientResponseError()
  return result.data
}
export function createPatientService(client: AxiosInstance, baseURL = env.apiBaseUrl) {
  const config = { baseURL, timeout: 20_000, withCredentials: false }
  return {
    getAll: async (filters: PatientFilters = {}, signal?: AbortSignal) =>
      parse(
        z.object({ patients: z.array(patientRecordSchema) }),
        (await client.get<unknown>('/patients/', { ...config, params: filters, signal })).data,
      ).patients,
    getByOrgId: async (orgId: string, signal?: AbortSignal) =>
      parse(
        z.object({ patients: z.array(patientRecordSchema) }),
        (
          await client.get<unknown>(`/patients/org/${encodeURIComponent(orgId)}`, {
            ...config,
            signal,
          })
        ).data,
      ).patients,
    getById: async (id: string, signal?: AbortSignal) =>
      parse(
        patientRecordSchema,
        (await client.get<unknown>(`/patients/${encodeURIComponent(id)}`, { ...config, signal }))
          .data,
      ),
    create: async (payload: PatientWrite) =>
      parse(patientRecordSchema, (await client.post<unknown>('/patients/', payload, config)).data),
    update: async (id: string, payload: PatientWrite) =>
      parse(
        patientRecordSchema,
        (await client.put<unknown>(`/patients/${encodeURIComponent(id)}`, payload, config)).data,
      ),
    associateProvider: async (id: string, providerUserId: string) => {
      try {
        await client.post(
          `/patients/${encodeURIComponent(id)}/providers`,
          { providerUserId },
          config,
        )
      } catch (error) {
        // The association endpoint returns 409 when this provider is already linked.
        if (!isAxiosError(error) || error.response?.status !== 409) throw error
      }
    },
    remove: async (id: string) =>
      parse(
        patientRecordSchema,
        (await client.delete<unknown>(`/patients/${encodeURIComponent(id)}`, config)).data,
      ),
  }
}
export function usePatientService() {
  return createPatientService(useApiClient())
}
