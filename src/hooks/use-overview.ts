import { useOverviewService } from '@/services/overview-services/overview-services'
import { useQuery } from '@tanstack/react-query'

export function useOverviewDashboard(orgId: string, yearMonth: string, page = 1, pageSize = 50) {
  console.log('Here')
  const service = useOverviewService()
  console.log('orgId: ', orgId)

  return useQuery({
    queryKey: ['emr-dashboard', orgId, yearMonth, page, pageSize],
    queryFn: () => service.getDashboard({ organisationId: orgId!, yearMonth, page, pageSize }),
    enabled: !!orgId,
  })
}
