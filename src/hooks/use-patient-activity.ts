import { useInfiniteQuery } from '@tanstack/react-query'
import { canReadInteractiveReport } from '@/features/patients/patient-permissions'
import { useAdminScope } from '@/hooks/use-administration'
import { usePatientActivityService } from '@/services/patient-activity-service'
import { useAuthStore } from '@/stores/auth-store'

export function patientActivityKey(patientId: string) {
  return ['patient-activity', patientId] as const
}

export function usePatientActivity(patientId: string, organisationId?: string) {
  const service = usePatientActivityService()
  const { user, orgId } = useAdminScope()
  const accessToken = useAuthStore((state) => state.auth.accessToken)
  return useInfiniteQuery({
    queryKey: [...patientActivityKey(patientId), organisationId, user?.id, orgId],
    enabled: !!accessToken && !!patientId && canReadInteractiveReport(user),
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) =>
      service.list({ patientId, organisationId, page: pageParam }, signal),
    getNextPageParam: ({ page, pageSize, total }) =>
      page * pageSize < total ? page + 1 : undefined,
  })
}
