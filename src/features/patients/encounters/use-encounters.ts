import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAdminScope } from '@/hooks/use-administration'
import { organizationId } from '@/lib/administration'
import {
  rpmNoteSchema,
  rpmNoteSectionSchema,
  type RpmNoteDetail,
  useRpmNoteService,
  type RpmNoteService,
} from '@/services/reading-services/rpm-note-service'
import type { PatientRecord } from '@/services/patient-services/patient-services'
import { useAuthStore } from '@/stores/auth-store'
import { patientPermissions } from '../patient-permissions'

export function useEncounters(patient: PatientRecord) {
  const { user, isSuperAdmin, orgId } = useAdminScope()
  const token = useAuthStore((state) => state.auth.accessToken)
  const permissions = patientPermissions(user)
  const allowed =
    !!token && permissions.read && (isSuperAdmin || (!!orgId && patient.organisationId === orgId))
  const key = ['rpm-encounters', user?.id, orgId, patient.id] as const
  const service = useRpmNoteService()
  return { key, service, allowed, canWrite: allowed && permissions.update }
}

export function useEncounterList(patient: PatientRecord) {
  const { key, service, allowed } = useEncounters(patient)
  return useQuery({
    queryKey: [...key, 'list'],
    queryFn: allowed ? ({ signal }) => service.list(patient.id, signal) : skipToken,
  })
}

export function useEncounter(patient: PatientRecord, id: string) {
  const { key, service, allowed } = useEncounters(patient)
  return useQuery({
    queryKey: [...key, id],
    queryFn: allowed
      ? async ({ signal }) => {
          const note = await service.get(id, signal)
          if (
            note.id !== id ||
            note.patientId !== patient.id ||
            (patient.organisationId && note.organisationId !== patient.organisationId)
          )
            throw new Error('This encounter does not belong to this patient.')
          return note
        }
      : skipToken,
    retry: false,
  })
}

export function useEncounterWrite(patient: PatientRecord, noteId?: string) {
  const { key, service, canWrite } = useEncounters(patient)
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (write: (service: RpmNoteService) => Promise<unknown>) => {
      const { user, accessToken } = useAuthStore.getState().auth
      const permissions = patientPermissions(user)
      if (
        !canWrite ||
        !user ||
        !accessToken ||
        user.id !== key[1] ||
        (user.role?.name !== 'Super Admin' && organizationId(user) !== patient.organisationId) ||
        !permissions.read ||
        !permissions.update
      )
        throw new Error('You do not have permission to change this encounter.')
      return write(service)
    },
    onSuccess: (result) => {
      if (!noteId) return
      const note = rpmNoteSchema.safeParse(result)
      const section = rpmNoteSectionSchema.safeParse(result)
      client.setQueryData<RpmNoteDetail>([...key, noteId], (current) => {
        if (!current) return current
        if (
          note.success &&
          note.data.id === current.id &&
          note.data.patientId === current.patientId
        )
          return { ...current, ...note.data }
        if (section.success)
          return {
            ...current,
            sections: [
              ...(current.sections ?? []).filter(
                (item) => item.sectionType !== section.data.sectionType,
              ),
              section.data,
            ],
          }
        return current
      })
    },
    onSettled: async () => {
      await client.invalidateQueries({ queryKey: noteId ? [...key, noteId] : key })
      if (noteId) await client.invalidateQueries({ queryKey: [...key, 'list'] })
    },
  })
}
