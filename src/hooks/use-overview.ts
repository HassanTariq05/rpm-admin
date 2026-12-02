import { useOverviewService } from '@/services/overview-services/overview-services'
import { useQuery } from '@tanstack/react-query'

export function useOverviewDashboard(
  orgId: string | null,
  from: string,
  to: string,
  page = 1,
  pageSize = 50,
) {
  const service = useOverviewService()

  return useQuery({
    queryKey: ['emr-dashboard', orgId, from, to, page, pageSize],

    queryFn: () =>
      service.getDashboard({
        organisationId: orgId!,
        from,
        to,
        page,
        pageSize,
      }),

    enabled: Boolean(orgId && from && to),
  })
}
