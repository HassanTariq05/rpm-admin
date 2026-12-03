import { act, cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import type { RpmDashboard } from '@/services/overview-services/overview-services'
import { useAuthStore } from '@/stores/auth-store'
import { OverviewProvider } from './overview-context'
import { OverviewPage } from './page'

const { dashboard } = vi.hoisted(() => ({
  dashboard: { data: undefined as RpmDashboard | undefined },
}))

vi.mock('@/hooks/use-overview', () => ({
  useOverviewDashboard: () => ({ data: dashboard.data, isLoading: false, isError: false }),
}))

vi.mock('@/hooks/use-organizations', () => ({
  useOrganizations: () => ({ data: [], isLoading: false }),
}))

afterEach(async () => {
  cleanup()
  dashboard.data = undefined
  useAuthStore.getState().auth.reset()
  await i18n.changeLanguage('en')
})

beforeEach(() => {
  useAuthStore.getState().auth.setUser({
    id: 'provider',
    name: 'Example Provider',
    email: 'provider@example.test',
    role: { id: 'provider-role', name: 'Provider' },
    organisation: { id: 'org-1', name: 'Example', status: 'active' },
    permissions: [],
  })
})

function renderOverview() {
  render(
    <OverviewProvider>
      <OverviewPage />
    </OverviewProvider>,
  )
}

it('shows zeroed trends, charts, and progress bars with no demo patients or metrics', () => {
  const { container } = render(
    <OverviewProvider>
      <OverviewPage />
    </OverviewProvider>,
  )

  const trendPills = screen.getAllByTitle('Trend data unavailable')
  expect(trendPills).toHaveLength(3)
  trendPills.forEach((pill) => expect(within(pill).getByText('0%')).toBeVisible())
  const sparklines = container.querySelectorAll('svg[viewBox="0 0 112 36"]')
  expect(sparklines).toHaveLength(3)
  sparklines.forEach((sparkline) =>
    expect(sparkline.querySelector('path[stroke]')?.getAttribute('d')).toMatch(/^M 0 32 C /),
  )
  expect(screen.getByRole('img', { name: 'Reading compliance' })).toBeVisible()
  screen
    .getAllByRole('progressbar')
    .forEach((bar) => expect(bar).toHaveAttribute('aria-valuenow', '0'))
  expect(screen.getByTitle('CCM completed: 0')).toBeInTheDocument()
  expect(screen.getByTitle('Care mgmt scheduled: 0')).toBeInTheDocument()
  expect(screen.getByText('No patients match the current search or status.')).toBeVisible()
  expect(screen.queryByText('Maria Alvarez')).not.toBeInTheDocument()
})

it('uses real dashboard totals and preserves the zero history when only aggregates are available', () => {
  dashboard.data = {
    organisationId: 'org-1',
    period: { from: '2026-11-01', to: '2026-11-30', timezone: 'UTC' },
    kpis: {
      activeRpmPatients: { count: 8 },
      enrolledThisMonth: { count: 2 },
      readingsCapturePct: { actualDays: 15, expectedDays: 20, pct: 75 },
      criticalAlerts: { available: true, count: 3 },
      carePlanAdherence: { available: false, pct: null },
      patientsAtRisk: { count: 1, reasons: { risingBp: 1, lowAdherence: 0 } },
      overdueFollowUps: { available: false, openOverdue: null },
    },
    completedServices: {
      rpmSetup: { completed: 2, scheduled: 5 },
      education: { completed: 1 },
      monitoring: { completed: 6 },
      ccm: { completed: 4 },
    },
    timeToReview: { available: false },
    patients: {
      page: 1,
      pageSize: 50,
      total: 1,
      rows: [
        {
          patientId: 'patient-1',
          firstName: 'Test',
          lastName: 'Patient',
          mrn: 'test-mrn',
          initials: 'TP',
          ageYears: 40,
          condition: 'Asthma',
          programs: ['RPM'],
          latestReading: null,
          status: 'Active',
        },
      ],
    },
  }
  renderOverview()
  expect(screen.getByText('2 enrolled this month')).toBeVisible()
  expect(screen.getByText('75%')).toBeVisible()
  expect(screen.getByText('3')).toBeVisible()
  expect(screen.getByTitle('CCM completed: 4')).toBeInTheDocument()
  expect(screen.getByTitle('RPM setup scheduled: 5')).toBeInTheDocument()
  expect(screen.getByText('Test Patient')).toBeVisible()
  expect(screen.getAllByTitle('Trend data unavailable')).toHaveLength(3)
})

it('translates Overview controls and charts when the language changes', async () => {
  renderOverview()
  expect(screen.getByRole('heading', { name: 'RPM summary' })).toBeVisible()

  await act(async () => {
    await i18n.changeLanguage('es')
  })
  expect(screen.getByRole('heading', { name: 'Resumen de RPM' })).toBeVisible()
  expect(screen.getByRole('radio', { name: 'En riesgo' })).toBeVisible()
  expect(screen.getByRole('img', { name: 'Cumplimiento de lecturas' })).toBeVisible()
})
