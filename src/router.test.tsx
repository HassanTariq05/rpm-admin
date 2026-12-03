import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useAuthStore, type AuthUser } from '@/stores/auth-store'
import { PERMISSIONS } from '@/types/permissions'
import { router as appRouter } from './router'

vi.mock('@/app/layout/app-shell', () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => children,
}))
vi.mock('@/features/dashboard/pages/dashboard-page', () => ({
  DashboardPage: () => <h1>Dashboard test</h1>,
}))
vi.mock('@/features/billing/billing-page', () => ({
  BillingPage: () => <h1>Billing test</h1>,
}))
vi.mock('@/features/orders/pages/orders-page', () => ({
  OrdersPage: () => <h1>Orders test</h1>,
}))

vi.mock('@/features/devices/pages/devices-page', () => ({
  DevicesPage: ({ linkedDeviceId }: { linkedDeviceId?: string }) => (
    <h1>Devices test {linkedDeviceId}</h1>
  ),
}))

vi.mock('@/features/patients/pages/patients-page', () => ({
  PatientsPage: ({
    linkedPatientId,
    onOpenEncounter,
  }: {
    linkedPatientId?: string
    onOpenEncounter: (id: string) => void
  }) => (
    <>
      <h1>Patients test {linkedPatientId}</h1>
      <button onClick={() => onOpenEncounter('patient-1')}>Open encounters</button>
    </>
  ),
}))
vi.mock('@/features/patients/encounters/patient-encounters-page', () => ({
  PatientEncountersPage: ({ patientId }: { patientId: string }) => (
    <h1>Encounters test {patientId}</h1>
  ),
}))
vi.mock('@/features/device-readings', () => ({
  DeviceReadingsPage: () => <h1>Device Readings test</h1>,
}))

afterEach(() => {
  cleanup()
  useAuthStore.getState().auth.reset()
})

it('redirects direct Orders URLs without Read and leaves an open Orders page if Read is revoked', async () => {
  const auth = useAuthStore.getState().auth
  const user: AuthUser = {
    id: 'viewer',
    name: 'Test viewer',
    email: 'viewer@example.test',
    permissions: ['orders.update'],
    role: { id: 'role-1', name: 'Administrator' },
  }
  auth.setAccessToken('synthetic-test-token')
  auth.setUser(user)
  const history = createMemoryHistory({ initialEntries: ['/orders'] })
  const router = createRouter({ routeTree: appRouter.routeTree, history })
  render(<RouterProvider router={router} />)
  expect(await screen.findByRole('heading', { name: 'Dashboard test' })).toBeInTheDocument()
  expect(history.location.pathname).toBe('/')
  expect(screen.queryByRole('heading', { name: 'Orders test' })).toBeNull()

  await act(async () => {
    auth.setUser({ ...user, permissions: ['orders.read'] })
    await router.navigate({ to: '/orders' })
  })
  expect(await screen.findByRole('heading', { name: 'Orders test' })).toBeInTheDocument()

  await act(async () => auth.setUser(user))
  expect(await screen.findByRole('heading', { name: 'Dashboard test' })).toBeInTheDocument()
  expect(history.location.pathname).toBe('/')
})

it('requires Devices Read for a deep link and redirects if Read is revoked', async () => {
  const auth = useAuthStore.getState().auth
  const user: AuthUser = {
    id: 'viewer',
    name: 'Test viewer',
    email: 'viewer@example.test',
    permissions: ['devices.update'],
    role: { id: 'role-1', name: 'Administrator' },
  }
  auth.setAccessToken('synthetic-test-token')
  auth.setUser(user)
  const history = createMemoryHistory({ initialEntries: ['/devices?deviceId=device-1'] })
  const router = createRouter({ routeTree: appRouter.routeTree, history })
  render(<RouterProvider router={router} />)
  expect(await screen.findByRole('heading', { name: 'Dashboard test' })).toBeInTheDocument()
  expect(history.location.pathname).toBe('/')
  expect(screen.queryByRole('heading', { name: 'Devices test device-1' })).toBeNull()

  await act(async () => {
    auth.setUser({ ...user, permissions: ['devices.read'] })
    await router.navigate({ to: '/devices', search: { deviceId: 'device-1' } })
  })
  expect(await screen.findByRole('heading', { name: 'Devices test device-1' })).toBeInTheDocument()

  await act(async () => auth.setUser(user))
  expect(await screen.findByRole('heading', { name: 'Dashboard test' })).toBeInTheDocument()
  expect(history.location.pathname).toBe('/')
})

it.each([
  {
    to: '/patients',
    search: { patientId: 'patient-1' },
    direct: '/patients?patientId=patient-1',
    denied: ['patients.update'],
    grant: 'patients.read',
    heading: 'Patients test patient-1',
  },
  {
    to: '/device-readings',
    search: {},
    direct: '/device-readings',
    denied: ['devices.read', 'readings.read'],
    grant: PERMISSIONS.READ_DEVICE_READINGS,
    heading: 'Device Readings test',
  },
] as const)(
  'requires $grant for direct navigation to $to and redirects after revocation',
  async ({ to, search, direct, denied, grant, heading }) => {
    const auth = useAuthStore.getState().auth
    const user: AuthUser = {
      id: 'viewer',
      name: 'Test viewer',
      email: 'viewer@example.test',
      permissions: [...denied],
      role: { id: 'role-1', name: 'Administrator' },
    }
    auth.setAccessToken('synthetic-test-token')
    auth.setUser(user)
    const history = createMemoryHistory({ initialEntries: [direct] })
    const router = createRouter({ routeTree: appRouter.routeTree, history })
    render(<RouterProvider router={router} />)
    expect(await screen.findByRole('heading', { name: 'Dashboard test' })).toBeInTheDocument()
    expect(history.location.pathname).toBe('/')

    await act(async () => {
      auth.setUser({ ...user, permissions: [grant] })
      await router.navigate({ to, search })
    })
    expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument()

    await act(async () => auth.setUser(user))
    expect(await screen.findByRole('heading', { name: 'Dashboard test' })).toBeInTheDocument()
    expect(history.location.pathname).toBe('/')
  },
)

it('requires Billing Read and a valid scope to navigate directly to Billing', async () => {
  const auth = useAuthStore.getState().auth
  const user: AuthUser = {
    id: 'viewer',
    name: 'Test viewer',
    email: 'viewer@example.test',
    organisation: { id: 'org-a', name: 'Test clinic', status: 'active' },
    permissions: ['billing.create', 'billing.update', 'billing.delete'],
    role: { id: 'role', name: 'Clinician' },
  }
  auth.setAccessToken('synthetic-test-token')
  auth.setUser(user)
  const history = createMemoryHistory({ initialEntries: ['/billing'] })
  const router = createRouter({ routeTree: appRouter.routeTree, history })
  render(<RouterProvider router={router} />)
  expect(await screen.findByRole('heading', { name: 'Dashboard test' })).toBeInTheDocument()

  await act(async () => {
    auth.setUser({ ...user, permissions: ['billing.read'] })
    await router.navigate({ to: '/billing' })
  })
  expect(await screen.findByRole('heading', { name: 'Billing test' })).toBeInTheDocument()
  await act(async () => auth.setUser(user))
  expect(await screen.findByRole('heading', { name: 'Dashboard test' })).toBeInTheDocument()

  await act(async () => {
    auth.setUser({ ...user, organisation: undefined, permissions: ['billing.read'] })
    await router.navigate({ to: '/billing' })
  })
  expect(await screen.findByRole('heading', { name: 'Dashboard test' })).toBeInTheDocument()

  await act(async () => {
    auth.setUser({
      ...user,
      organisation: undefined,
      permissions: ['billing.read'],
      role: { id: 'admin', name: 'Super Admin' },
    })
    await router.navigate({ to: '/billing' })
  })
  expect(await screen.findByRole('heading', { name: 'Billing test' })).toBeInTheDocument()
})

it('navigates from Patients to a patient encounter inside the app router', async () => {
  const auth = useAuthStore.getState().auth
  auth.setAccessToken('synthetic-test-token')
  auth.setUser({
    id: 'viewer',
    name: 'Test viewer',
    email: 'viewer@example.test',
    permissions: [PERMISSIONS.READ_PATIENT],
    role: { id: 'role-1', name: 'Administrator' },
  })
  const history = createMemoryHistory({ initialEntries: ['/patients'] })
  const router = createRouter({ routeTree: appRouter.routeTree, history })
  render(<RouterProvider router={router} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Open encounters' }))
  expect(await screen.findByRole('heading', { name: 'Encounters test patient-1' })).toBeVisible()
  expect(history.location.pathname).toBe('/patients/patient-1/encounters')
})
