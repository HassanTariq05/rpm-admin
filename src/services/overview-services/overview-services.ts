import type { AxiosInstance } from 'axios'
import { useApiClient } from '@/lib/axios'

export interface DashboardPatient {
  patientId: string
  firstName: string
  lastName: string
  mrn: string
  initials: string
  ageYears: number
  condition: string
  programs: string[]
  latestReading: {
    id: string
    readingType: string
    deviceId: string
    deviceModel: string
    deviceLabel?: string
    recordedAt: string
    receivedAt?: string
    displayValue: string
  } | null
  status: string
}

export interface RpmDashboard {
  organisationId: string
  period: {
    from: string
    to: string
    timezone: string
  }
  kpis: {
    activeRpmPatients: { count: number }
    enrolledThisMonth: { count: number }
    readingsCapturePct: {
      actualDays: number
      expectedDays: number
      pct: number
      approximate?: boolean
    }
    criticalAlerts: { available: boolean; count: number | null }
    carePlanAdherence: { available: boolean; pct: number | null; onPlan?: number; total?: number }
    patientsAtRisk: {
      count: number
      approximate?: boolean
      reasons: {
        risingBp: number
        lowAdherence: number
      }
    }
    overdueFollowUps: { available: boolean; openOverdue: number | null; totalOpen?: number }
  }
  completedServices: Record<
    'rpmSetup' | 'education' | 'monitoring' | 'ccm',
    { completed: number; scheduled?: number | null }
  >
  timeToReview: { available: boolean }
  patients: {
    page: number
    pageSize: number
    total: number
    rows: DashboardPatient[]
  }
}

export interface DashboardParams {
  organisationId: string
  from: string
  to: string
  page?: number
  pageSize?: number
}

export function createOverviewService(client: AxiosInstance) {
  return {
    getDashboard: async ({ organisationId, from, to, page = 1, pageSize = 50 }: DashboardParams) =>
      (
        await client.get<RpmDashboard>('/emr/dashboard', {
          params: {
            organisationId,
            from,
            to,
            page,
            pageSize,
          },
        })
      ).data,
  }
}

export function useOverviewService() {
  return createOverviewService(useApiClient())
}
