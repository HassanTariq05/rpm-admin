import { cleanup, render as renderView, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { thermometerReading } from '@/features/device-readings/readings.fixtures'
import type { ReportAiInput } from '../report-ai-summary-contract'
import { PatientInteractiveReportDialog } from './patient-interactive-report-dialog'

const queries = vi.hoisted(() => ({
  patient: vi.fn(),
  notes: { getAll: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
  billing: { createTime: vi.fn(), createCommunication: vi.fn() },
  providers: vi.fn(),
  saveIcd10: vi.fn(),
  activity: vi.fn(),
  createPdf: vi.fn(),
  token: undefined as string | undefined,
  permissions: ['patients.read', 'interactive_report.read'],
  organisationId: undefined as string | undefined,
}))
vi.mock('@/hooks/use-patient-icd10', () => ({
  usePatientIcd10: () => ({
    data: [{ code: 'I10', description: 'Essential hypertension', category: 'Hypertension' }],
  }),
  useSavePatientIcd10: () => ({ mutateAsync: queries.saveIcd10, isPending: false }),
  useIcd10CatalogPages: () => {
    const [expanded, setExpanded] = useState(false)
    return {
      data: {
        pages: [
          {
            codes: [
              { code: 'I10', description: 'Essential hypertension', category: 'Hypertension' },
            ],
          },
          ...(expanded
            ? [{ codes: [{ code: 'E11.9', description: 'Type 2 diabetes without complications' }] }]
            : []),
        ],
      },
      hasNextPage: !expanded,
      fetchNextPage: () => setExpanded(true),
    }
  },
}))
vi.mock('@/hooks/useReadings', () => ({
  useReadingsByPatient: queries.patient,
}))
vi.mock('@/hooks/use-readings-realtime', () => ({ useReadingsRealtime: vi.fn() }))
vi.mock('@/stores/auth-store', () => {
  const getState = () => ({
    auth: {
      user: {
        name: 'Taylor Clinician',
        id: 'clinician',
        permissions: queries.permissions,
        organisationId: queries.organisationId,
      },
      accessToken: queries.token,
    },
  })
  return {
    useAuthStore: Object.assign(
      (select: (state: ReturnType<typeof getState>) => unknown) => select(getState()),
      { getState },
    ),
  }
})
vi.mock('@/services/patient-services/provider-note-services', () => ({
  useProviderNoteService: () => queries.notes,
}))
vi.mock('@/services/patient-activity-service', () => ({
  usePatientActivityService: () => ({ list: queries.activity }),
}))
vi.mock('@/services/user-services/user-services', () => ({
  useUserService: () => ({ getByRoleName: queries.providers }),
}))
vi.mock('@/services/billing-services/billing-services', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/billing-services/billing-services')>()),
  useBillingService: () => queries.billing,
}))
vi.mock('@/features/reports/download-report-pdf', () => ({
  downloadReportPdf: async (
    _filename: string,
    createPdf: (logo: ArrayBuffer) => Promise<Uint8Array>,
  ) => createPdf(new ArrayBuffer(0)),
  printReportPdf: async (createPdf: (logo: ArrayBuffer) => Promise<Uint8Array>) =>
    createPdf(new ArrayBuffer(0)),
}))
vi.mock('../patient-rpm-pdf', () => ({ createPatientRpmPdf: queries.createPdf }))
vi.mock('@/hooks/use-devices', () => ({
  usePatientDevices: () => ({
    data: [
      { id: 'scale', imei: '123', deviceModel: 'Home scale' },
      { id: 'thermometer', imei: '456', deviceModel: 'Thermometer A' },
      { id: 'other', imei: '789', deviceModel: 'Thermometer B' },
      { id: 'unused', imei: '999', deviceModel: 'Spare monitor' },
    ],
  }),
}))

function render(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  return renderView(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

const patient = { id: 'patient-a', isActive: true, firstName: 'Alex' }
function localRange(from: string, to: string) {
  return {
    from: new Date(`${from}T00:00:00.000`).toISOString(),
    to: new Date(`${to}T23:59:59.999`).toISOString(),
  }
}
const range = localRange('2026-11-01', '2026-11-30')

beforeEach(() => {
  queries.notes.getAll.mockResolvedValue([])
  queries.providers.mockResolvedValue([])
  queries.activity.mockResolvedValue({ activities: [], page: 1, pageSize: 50, total: 0 })
  queries.saveIcd10.mockResolvedValue(undefined)
  queries.permissions = ['patients.read', 'interactive_report.read']
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-26T12:00:00Z'))
  queries.patient.mockReturnValue({
    data: [
      { ...thermometerReading, id: 'temp-a', imei: '456', deviceModel: 'Thermometer A' },
      { ...thermometerReading, id: 'temp-b', imei: '789', deviceModel: 'Thermometer B' },
      {
        ...thermometerReading,
        id: 'weight-a',
        deviceId: 'scale',
        imei: null,
        deviceModel: 'Home scale',
        readingType: 'weight',
        payload: { weight_lbs: 170 },
      },
    ],
  })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
  queries.token = undefined
  queries.organisationId = undefined
})

it('shows selected ICD-10 codes and links or unlinks codes from the report picker', async () => {
  queries.organisationId = 'org-a'
  queries.permissions.push('patients.update')
  render(
    <PatientInteractiveReportDialog
      record={{ ...patient, organisationId: 'org-a' }}
      onClose={vi.fn()}
    />,
  )
  const user = userEvent.setup()
  const trigger = screen.getByRole('button', { name: 'Edit ICD-10 codes' })
  expect(trigger).toHaveTextContent('I10')
  await user.click(trigger)
  const list = await screen.findByRole('listbox', { name: 'ICD-10 catalog' })
  const hypertension = within(list).getByRole('option', { name: /I10/ })
  expect(hypertension).toHaveAttribute('aria-selected', 'true')
  expect(within(list).queryByRole('option', { name: /E11\.9/ })).not.toBeInTheDocument()
  const seeMore = screen.getByRole('button', { name: 'See more' })
  expect(list.parentElement).toContainElement(seeMore)
  await user.click(seeMore)
  expect(hypertension).toHaveAttribute('aria-selected', 'true')
  expect(screen.queryByRole('button', { name: 'See more' })).not.toBeInTheDocument()
  await user.click(within(list).getByRole('option', { name: /E11\.9/ }))
  expect(queries.saveIcd10).toHaveBeenLastCalledWith(
    expect.objectContaining({
      patientId: patient.id,
      changes: [
        {
          type: 'add',
          code: { code: 'E11.9', description: 'Type 2 diabetes without complications' },
        },
      ],
    }),
  )
  await user.click(hypertension)
  expect(queries.saveIcd10).toHaveBeenLastCalledWith(
    expect.objectContaining({
      patientId: patient.id,
      changes: [{ type: 'remove', code: 'I10' }],
    }),
  )
})

it('logs clinical time and communications from the shared note with the correct billing scope', async () => {
  const user = userEvent.setup()
  queries.token = 'test-auth'
  queries.organisationId = 'org-a'
  queries.permissions.push('billing.read', 'billing.create')
  queries.providers.mockResolvedValue([
    { id: 'provider-a', name: 'Dr. Rivera', organisationId: 'org-a' },
    { id: 'provider-b', name: 'Dr. Morgan', organisationId: 'org-a' },
    { id: 'provider-c', name: 'Dr. Lee', organisationId: 'org-b' },
  ])
  queries.patient.mockReturnValue({ data: [] })
  render(
    <PatientInteractiveReportDialog
      record={{ ...patient, organisationId: 'org-a' }}
      onClose={vi.fn()}
    />,
  )
  const log = screen.getByRole('region', { name: 'Log activity' })
  const logger = within(screen.getByRole('tabpanel', { name: 'Logging' }))
  const editor = await screen.findByRole('textbox', { name: "Doctor's Notes" }, { timeout: 5000 })
  expect(log.compareDocumentPosition(editor) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(
    editor.compareDocumentPosition(logger.getByRole('button', { name: 'Log clinical time' })) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy()
  expect(screen.getByText('Enter notes')).toBeVisible()
  await waitFor(() =>
    expect(queries.providers).toHaveBeenCalledWith('Provider', expect.any(AbortSignal)),
  )
  const providerButton = logger.getByRole('button', { name: /Provider/i })
  await waitFor(() => expect(providerButton).toBeEnabled())
  await user.click(providerButton)
  expect(await screen.findByRole('option', { name: 'Dr. Rivera' })).toBeVisible()
  expect(screen.queryByRole('option', { name: 'Dr. Lee' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('option', { name: 'Dr. Rivera' }))
  editor.innerHTML = '<p>Discussed <strong>home readings.</strong></p>'
  await waitFor(() => expect(screen.queryByText('Enter notes')).not.toBeInTheDocument())
  const duration = logger.getByRole('textbox', { name: 'Duration (hh:mm)' })
  await user.clear(duration)
  await user.type(duration, '00:99')
  await user.click(logger.getByRole('button', { name: 'Log clinical time' }))
  expect(logger.getByRole('alert')).toHaveTextContent('Enter a duration in hours and minutes')
  expect(queries.billing.createTime).not.toHaveBeenCalled()

  await user.click(logger.getByRole('button', { name: 'Duration presets' }))
  await user.click(await screen.findByRole('menuitem', { name: '80 min' }))
  expect(duration).toHaveValue('01:20')
  await user.click(logger.getByRole('button', { name: /Service/ }))
  await user.click(await screen.findByRole('option', { name: 'CCM' }))
  await user.click(logger.getByRole('button', { name: 'Log clinical time' }))
  expect(logger.getByRole('alert')).toHaveTextContent('Choose a pathway.')
  await user.click(logger.getByRole('button', { name: /Care pathway/ }))
  await user.click(await screen.findByRole('option', { name: 'Clinical staff' }))
  await user.click(logger.getByRole('button', { name: 'Log clinical time' }))
  await waitFor(() =>
    expect(queries.billing.createTime).toHaveBeenCalledWith({
      patientId: 'patient-a',
      organisationId: 'org-a',
      serviceCategory: 'CCM',
      activityType: 'data_review',
      pathway: 'CLINICAL_STAFF',
      providerId: 'provider-a',
      startTime: '2026-11-26T10:40:00.000Z',
      endTime: '2026-11-26T12:00:00.000Z',
      durationMinutes: 80,
      documentation: 'Discussed home readings.',
    }),
  )
  expect(queries.billing.createCommunication).not.toHaveBeenCalled()
  await waitFor(() => expect(duration).toHaveValue('00:00'))
  await waitFor(() => expect(editor).not.toHaveTextContent('Discussed home readings.'))
  editor.innerHTML = '<p>Reviewed the follow-up plan.</p>'
  await waitFor(() => expect(logger.queryByText('Enter notes')).not.toBeInTheDocument())

  await user.click(logger.getByRole('button', { name: 'Communication' }))
  await user.click(logger.getByRole('button', { name: /Provider/i }))
  await user.click(await screen.findByRole('option', { name: 'Dr. Morgan' }))
  await user.click(logger.getByRole('button', { name: /Communication type/ }))
  await user.click(await screen.findByRole('option', { name: 'Video' }))
  const interactive = logger.getByRole('checkbox', { name: 'Interactive communication' })
  const square = interactive.closest('label')!.querySelector('[data-slot="checkbox-control"]')!
  await user.click(square)
  expect(interactive).toBeChecked()
  await user.click(logger.getByText('Interactive communication'))
  expect(interactive).not.toBeChecked()
  await user.click(square)
  await user.type(logger.getByRole('textbox', { name: 'Outcome (optional)' }), 'Reached patient')
  await user.click(logger.getByRole('button', { name: 'Start timer' }))
  expect(duration).toHaveValue('00:00:00')
  await user.click(screen.getByRole('tab', { name: 'Activity' }))
  expect(screen.queryByRole('region', { name: 'Log activity' })).not.toBeInTheDocument()
  expect(screen.getByRole('tabpanel', { name: 'Activity' })).toBeVisible()
  vi.setSystemTime(new Date('2026-11-26T12:00:02Z'))
  await user.click(screen.getByRole('tab', { name: 'Logging' }))
  await waitFor(() => expect(duration).toHaveValue('00:00:02'), { timeout: 2500 })
  expect(editor).toHaveTextContent('Reviewed the follow-up plan.')
  vi.setSystemTime(new Date('2026-11-26T12:01:15Z'))
  await user.click(logger.getByRole('button', { name: 'Pause timer' }))
  expect(duration).toHaveValue('00:01:15')
  vi.setSystemTime(new Date('2026-11-26T12:08:00Z'))
  await user.click(logger.getByRole('button', { name: 'Resume timer' }))
  expect(duration).toHaveValue('00:01:15')
  vi.setSystemTime(new Date('2026-11-26T12:08:50Z'))
  queries.billing.createCommunication.mockRejectedValueOnce(new Error('Communication failed'))
  await user.click(logger.getByRole('button', { name: 'Record communication' }))
  expect(await logger.findByRole('alert')).toHaveTextContent('The billing request failed')
  expect(editor).toHaveTextContent('Reviewed the follow-up plan.')
  await user.click(logger.getByRole('button', { name: 'Record communication' }))
  await waitFor(() =>
    expect(queries.billing.createCommunication).toHaveBeenCalledWith({
      patientId: 'patient-a',
      organisationId: 'org-a',
      communicationType: 'video',
      providerId: 'provider-b',
      communicationDatetime: '2026-11-26T12:00:00.000Z',
      isInteractive: true,
      durationMinutes: 2,
      outcome: 'Reached patient',
      documentation: 'Reviewed the follow-up plan.',
    }),
  )
  expect(queries.billing.createTime).toHaveBeenCalledTimes(1)
  expect(queries.notes.create).not.toHaveBeenCalled()
  await waitFor(() => expect(editor).not.toHaveTextContent('Reviewed the follow-up plan.'))
})

it('keeps both clinical timestamps on the selected local date', async () => {
  queries.token = 'test-auth'
  queries.organisationId = 'org-a'
  queries.permissions.push('billing.read', 'billing.create')
  queries.patient.mockReturnValue({ data: [] })
  vi.setSystemTime(new Date(2026, 10, 26, 0, 10))
  const user = userEvent.setup()
  render(
    <PatientInteractiveReportDialog
      record={{ ...patient, organisationId: 'org-a' }}
      onClose={vi.fn()}
    />,
  )
  const logging = within(screen.getByRole('tabpanel', { name: 'Logging' }))
  await user.click(logging.getByRole('button', { name: 'Today' }))
  const calendar = within(await screen.findByRole('dialog', { name: 'Logging date' }))
  await user.click(calendar.getByRole('button', { name: /November 24, 2026/ }))
  expect(logging.getByRole('button', { name: 'Nov 24' })).toBeVisible()
  await user.click(logging.getByRole('button', { name: 'Duration presets' }))
  await user.click(await screen.findByRole('menuitem', { name: '20 min' }))
  await user.click(logging.getByRole('button', { name: 'Log clinical time' }))
  await waitFor(() =>
    expect(queries.billing.createTime).toHaveBeenCalledWith(
      expect.objectContaining({
        startTime: new Date(2026, 10, 24, 0, 0).toISOString(),
        endTime: new Date(2026, 10, 24, 0, 20).toISOString(),
        durationMinutes: 20,
      }),
    ),
  )
})

it('hides billing logging when the report patient is outside the user organization', () => {
  queries.organisationId = 'another-org'
  queries.permissions.push('billing.read', 'billing.create')
  render(
    <PatientInteractiveReportDialog
      record={{ ...patient, organisationId: 'org-a' }}
      onClose={vi.fn()}
    />,
  )
  expect(screen.queryByRole('region', { name: 'Log activity' })).not.toBeInTheDocument()
})

it('shows the report beside note history and the composer and exports formatted notes from the header', async () => {
  const user = userEvent.setup()
  queries.token = 'test-auth'
  queries.permissions.push('patients.update')
  let finishSummary!: () => void
  const summaryReady = new Promise<void>((resolve) => {
    finishSummary = resolve
  })
  const fetchSummary = vi.fn(async (_path: string, options: RequestInit) => {
    await summaryReady
    const input = JSON.parse(String(options.body)) as ReportAiInput
    return Response.json({
      devices: input.groups.map((group, index) => ({
        group: index,
        overview:
          group.type === 'weight'
            ? `Weight averaged ${group.stats.weightKg?.mean} kg.`
            : 'Temperature was recorded.',
        events: [],
      })),
    })
  })
  vi.stubGlobal('fetch', fetchSummary)
  const initialReadings = queries.patient().data
  queries.patient.mockImplementation(({ from }: { from?: string }) =>
    from === localRange('2026-11-26', '2026-11-26').from
      ? {
          data: initialReadings.map((reading: typeof thermometerReading) =>
            reading.id === 'weight-a' ? { ...reading, payload: { weight_lbs: 174 } } : reading,
          ),
        }
      : { data: initialReadings },
  )
  render(
    <PatientInteractiveReportDialog
      record={{
        ...patient,
        dob: '1980-05-12',
        gender: 'female',
        bloodGroup: 'O+',
        mrn: 'MRN-123',
        email: 'alex@example.test',
        phone: '+15551234567',
        nationalId: 'demo-id',
      }}
      onClose={vi.fn()}
    />,
  )
  const report = within(screen.getByRole('dialog', { name: 'Interactive Report' }))
  const details = report.getByRole('region', { name: 'Patient details' })
  const fields = within(details)
  expect(fields.getByRole('region', { name: 'ICD-10' })).toHaveTextContent('I10')
  expect(fields.getByText(/female/i).nextElementSibling).toHaveTextContent('46 yrs')
  expect(fields.getByText('O+')).toBeInTheDocument()
  const labels = ['MRN', 'Email', 'Phone', 'Date of birth', 'Blood group', 'BMI'].map((label) =>
    fields.getByText(label),
  )
  for (let index = 1; index < labels.length; index++) {
    expect(
      labels[index - 1]!.compareDocumentPosition(labels[index]!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  }
  expect(fields.queryByText('National ID')).not.toBeInTheDocument()
  expect(fields.queryByText('demo-id')).not.toBeInTheDocument()
  expect(fields.getByText('Email').parentElement?.nextElementSibling).toHaveTextContent(
    'alex@example.test',
  )

  const notesRegion = report.getByRole('region', { name: "Doctor's Notes" })
  expect(details.parentElement?.nextElementSibling).toBe(notesRegion.closest('aside'))
  expect(report.getByRole('tab', { name: 'Logging' })).toHaveAttribute('aria-selected', 'true')
  expect(report.queryByRole('region', { name: 'Note history' })).not.toBeInTheDocument()
  expect(within(notesRegion).queryByRole('heading')).not.toBeInTheDocument()
  const notes = within(notesRegion)
  expect(notes.queryByRole('region', { name: 'Log activity' })).not.toBeInTheDocument()
  const generating = await notes.findByText('Generating...', {}, { timeout: 5000 })
  expect(generating).toHaveClass('patient-report-summary-shimmer')
  expect(generating.closest('.patient-rich-text-surface')).toBeInTheDocument()
  expect(notes.queryByText('Enter notes')).not.toBeInTheDocument()
  expect(notes.queryByRole('button', { name: 'Save note' })).not.toBeInTheDocument()
  const editor = await notes.findByRole('textbox', { name: "Doctor's Notes" })
  finishSummary()
  await waitFor(() => expect(editor).toHaveTextContent('77.11 kg'))
  expect(notes.queryByText('Generating...')).not.toBeInTheDocument()
  await user.click(report.getByRole('tab', { name: 'Notes' }))
  expect(
    await within(report.getByRole('tabpanel', { name: 'Notes' })).findByText('No saved notes yet.'),
  ).toBeInTheDocument()
  await user.click(report.getByRole('tab', { name: 'Logging' }))
  expect(editor).toHaveTextContent('Temperature · Thermometer A')
  const download = report.getByRole('button', { name: 'Generate Report' })
  const print = report.getByRole('button', { name: 'Print Report' })
  const [close] = report.getAllByRole('button', { name: 'Close' })
  expect(print.nextElementSibling).toBe(download)
  expect(download.parentElement?.parentElement?.nextElementSibling).toBe(close)
  expect(download).toHaveTextContent(/^$/)
  await user.click(report.getByRole('button', { name: 'Today' }))
  await waitFor(() => expect(editor).toHaveTextContent('78.93 kg'))
  editor.innerHTML = '<p><strong>Follow up</strong> <em>next week.</em></p>'
  await waitFor(() => expect(notes.queryByText('Enter notes')).not.toBeInTheDocument())
  expect(notes.getByRole('button', { name: 'Bold' })).toBeInTheDocument()
  await user.click(report.getByRole('button', { name: /All Devices/ }))
  await user.click(await screen.findByRole('option', { name: 'Home scale' }))
  if (screen.queryByRole('listbox')) await user.keyboard('{Escape}')
  await waitFor(() => expect(download).toBeEnabled())
  expect(editor).toHaveTextContent(/^Follow up next week\.$/)
  const body = String(fetchSummary.mock.lastCall?.[1].body)
  expect(JSON.parse(body)).toMatchObject({ selectedDays: 1, groups: [{ type: 'weight' }] })
  expect(body).not.toMatch(
    /patient-a|MRN-123|alex@example|Home scale|2026-11-26|Follow up|test-auth/,
  )
  await user.click(download)
  await waitFor(() =>
    expect(queries.createPdf).toHaveBeenCalledWith(
      expect.objectContaining({
        patient: expect.objectContaining({ mrn: 'MRN-123' }),
        icd10Codes: ['I10'],
        generatedBy: 'Taylor Clinician',
        from: '2026-11-26',
        to: '2026-11-26',
        devices: ['Home scale'],
        readingSummary: [
          {
            title: 'Weight · Home scale',
            lines: ['Weight averaged 78.93 kg.'],
          },
        ],
        notes: [
          {
            indent: 0,
            quote: false,
            spans: [
              { text: 'Follow up', bold: true },
              { text: ' ' },
              { text: 'next week.', italic: true },
            ],
          },
        ],
        groups: [
          expect.objectContaining({
            model: 'Home scale',
            readings: [expect.objectContaining({ id: 'weight-a' })],
          }),
        ],
      }),
      expect.any(ArrayBuffer),
    ),
  )
  await user.click(print)
  await waitFor(() => expect(queries.createPdf).toHaveBeenCalledTimes(2))
  expect(queries.createPdf.mock.calls[1]?.[0]).toEqual(queries.createPdf.mock.calls[0]?.[0])
  expect(editor).toBeVisible()
})

it('uses patient readings for all, single, and multiple device selections', async () => {
  const user = userEvent.setup()
  render(<PatientInteractiveReportDialog record={patient} onClose={vi.fn()} />)
  expect(queries.patient).toHaveBeenLastCalledWith({ ...range, patientId: patient.id })
  expect(screen.getByRole('button', { name: /All Devices/ })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Generate Report' }))
  await waitFor(() =>
    expect(queries.createPdf).toHaveBeenCalledWith(
      expect.objectContaining({
        devices: ['Home scale', 'Thermometer A', 'Thermometer B', 'Spare monitor'],
      }),
      expect.any(ArrayBuffer),
    ),
  )
  expect(screen.getByRole('heading', { name: 'Weight' })).toBeInTheDocument()
  const thermometerA = within(
    screen.getByRole('region', { name: 'Temperature · Thermometer A · 456' }),
  )
  const thermometerB = within(
    screen.getByRole('region', { name: 'Temperature · Thermometer B · 789' }),
  )
  const expectedTime = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(thermometerReading.recordedAt!))
  expect(thermometerA.getByRole('cell', { name: expectedTime })).toBeInTheDocument()
  expect(
    thermometerA.getByRole('columnheader', { name: 'Recorded (local time)' }),
  ).toBeInTheDocument()
  expect(thermometerA.getByRole('heading', { name: 'Temperature' })).toBeInTheDocument()
  expect(thermometerA.getByText('Model').nextElementSibling).toHaveTextContent('Thermometer A')
  expect(thermometerA.getByText('IMEI').nextElementSibling).toHaveTextContent('456')
  expect(thermometerB.getByText('Model').nextElementSibling).toHaveTextContent('Thermometer B')
  expect(thermometerB.getByText('IMEI').nextElementSibling).toHaveTextContent('789')
  const scale = within(screen.getByRole('region', { name: 'Weight · Home scale · 123' }))
  expect(scale.getByText('IMEI').nextElementSibling).toHaveTextContent('123')

  const toggle = async (label: string) => {
    if (!screen.queryByRole('listbox'))
      await user.click(screen.getByRole('button', { name: /Devices/i }))
    await user.click(await screen.findByRole('option', { name: label }))
  }
  await toggle('Home scale')
  if (screen.queryByRole('listbox')) await user.keyboard('{Escape}')
  expect(queries.patient).toHaveBeenLastCalledWith({ ...range, patientId: patient.id })
  expect(screen.getByRole('cell', { name: 'Home scale' })).toBeInTheDocument()
  expect(screen.queryByRole('cell', { name: 'Thermometer A' })).not.toBeInTheDocument()
  await toggle('Thermometer A')
  if (screen.queryByRole('listbox')) await user.keyboard('{Escape}')
  expect(queries.patient).toHaveBeenLastCalledWith({ ...range, patientId: patient.id })
  expect(screen.getByRole('cell', { name: 'Home scale' })).toBeInTheDocument()
  expect(screen.getByRole('cell', { name: 'Thermometer A' })).toBeInTheDocument()
  expect(screen.queryByRole('cell', { name: 'Thermometer B' })).not.toBeInTheDocument()
})

it('offers a previous-month shortcut when there are no readings', async () => {
  queries.patient.mockReturnValue({ data: [] })
  const user = userEvent.setup()
  render(<PatientInteractiveReportDialog record={patient} onClose={vi.fn()} />)
  expect(screen.getByText('No readings in this date range')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Previous month' }))
  expect(queries.patient).toHaveBeenLastCalledWith({
    patientId: patient.id,
    ...localRange('2026-10-01', '2026-10-31'),
  })
})

it('applies dates selected in the calendar to the API query', async () => {
  const user = userEvent.setup()
  render(<PatientInteractiveReportDialog record={patient} onClose={vi.fn()} />)
  await user.click(screen.getByRole('button', { name: /Choose reading dates/ }))
  await user.click(await screen.findByRole('button', { name: /November 5, 2026/ }))
  await user.click(screen.getByRole('button', { name: /November 15, 2026/ }))
  await waitFor(() =>
    expect(queries.patient).toHaveBeenLastCalledWith({
      patientId: patient.id,
      ...localRange('2026-11-05', '2026-11-15'),
    }),
  )
})

it('applies quick ranges and allows a custom range afterward', async () => {
  const user = userEvent.setup()
  render(<PatientInteractiveReportDialog record={patient} onClose={vi.fn()} />)
  const shortcuts = within(screen.getByRole('group', { name: 'Date range shortcuts' }))
  for (const [label, from, to] of [
    ['Today', '2026-11-26', '2026-11-26'],
    ['Week', '2026-11-20', '2026-11-26'],
    ['Last 30 days', '2026-10-28', '2026-11-26'],
    ['6 months', '2026-05-26', '2026-11-26'],
  ] as const) {
    const shortcut = shortcuts.getByRole('button', { name: label })
    await user.click(shortcut)
    expect(shortcut).toHaveAttribute('aria-pressed', 'true')
    expect(queries.patient).toHaveBeenLastCalledWith({
      patientId: patient.id,
      ...localRange(from, to),
    })
  }
  const all = shortcuts.getByRole('button', { name: 'All' })
  await user.click(all)
  expect(all).toHaveAttribute('aria-pressed', 'true')
  expect(queries.patient).toHaveBeenLastCalledWith({ patientId: patient.id })
  await user.click(screen.getByRole('button', { name: 'Generate Report' }))
  await waitFor(() => expect(queries.createPdf).toHaveBeenCalledOnce())
  expect(queries.createPdf.mock.calls[0]?.[0]).not.toHaveProperty('from')
  await user.click(screen.getByRole('button', { name: /Choose reading dates/ }))
  await user.click(await screen.findByRole('button', { name: /November 5, 2026/ }))
  await user.click(screen.getByRole('button', { name: /November 15, 2026/ }))
  expect(all).toHaveAttribute('aria-pressed', 'false')
  expect(queries.patient).toHaveBeenLastCalledWith({
    patientId: patient.id,
    ...localRange('2026-11-05', '2026-11-15'),
  })
})

it('does not load the report without Interactive Report Read', () => {
  queries.permissions = ['patients.read']
  render(<PatientInteractiveReportDialog record={patient} onClose={vi.fn()} />)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(queries.patient).not.toHaveBeenCalled()
})

it('loads more patient activity with the documented patient and organisation filters', async () => {
  queries.token = 'test-auth'
  queries.patient.mockReturnValue({ data: [] })
  const currentYear = new Date(2026, 10, 26, 12).toISOString()
  const lastYear = new Date(2025, 10, 26, 12).toISOString()
  const activity = [
    {
      id: '1',
      source: 'billing',
      action: 'time_entry.created',
      summary: 'Logged clinical time',
      createdAt: currentYear,
    },
    {
      id: '2',
      source: 'patient',
      action: 'patient.updated',
      summary: 'Updated patient details',
      createdAt: lastYear,
    },
    {
      id: '3',
      source: 'device',
      action: 'device.assigned',
      summary: 'Assigned a device',
      createdAt: lastYear,
    },
  ]
  queries.activity.mockImplementation(async ({ page }: { page: number }) => ({
    page,
    pageSize: 2,
    total: activity.length,
    activities: activity.slice((page - 1) * 2, page * 2),
  }))
  const user = userEvent.setup()
  render(
    <PatientInteractiveReportDialog
      record={{ ...patient, organisationId: 'org-a' }}
      onClose={vi.fn()}
    />,
  )
  expect(queries.activity).not.toHaveBeenCalled()
  await user.click(screen.getByRole('tab', { name: 'Activity' }))
  const billingEntry = (await screen.findByText('Logged clinical time')).closest('li')!
  expect(within(billingEntry).queryByText('Billing')).not.toBeInTheDocument()
  expect(within(billingEntry).getByText('Nov 26, 12:00 PM')).toHaveAttribute(
    'datetime',
    currentYear,
  )
  const patientEntry = screen.getByText('Updated patient details').closest('li')!
  expect(within(patientEntry).getByText('Nov 26, 2025, 12:00 PM')).toHaveAttribute(
    'datetime',
    lastYear,
  )
  expect(queries.activity).toHaveBeenCalledWith(
    { patientId: patient.id, organisationId: 'org-a', page: 1 },
    expect.any(AbortSignal),
  )
  await user.click(screen.getByRole('button', { name: 'Load more' }))
  const deviceEntry = (await screen.findByText('Assigned a device')).closest('li')!
  expect(within(deviceEntry).getByText('Nov 26, 2025, 12:00 PM')).toBeVisible()
  expect(queries.activity).toHaveBeenLastCalledWith(
    { patientId: patient.id, organisationId: 'org-a', page: 2 },
    expect.any(AbortSignal),
  )
})

it('saves separate provider notes and includes saved notes in exports', async () => {
  queries.token = 'test-auth'
  queries.permissions.push('patients.update')
  queries.patient.mockReturnValue({ data: [] })
  const saved = {
    id: 'note-a',
    patientId: patient.id,
    body: '<p><strong>Saved provider note</strong></p>',
    createdAt: new Date(2026, 10, 20, 11, 2).toISOString(),
  }
  const older = {
    ...saved,
    id: 'last-year',
    body: 'Prior year note',
    createdAt: new Date(2025, 10, 20, 11, 2).toISOString(),
  }
  const newNote = { ...saved, id: 'new-note', body: '<p>Provider follow-up</p>' }
  queries.notes.getAll.mockResolvedValue([saved, older])
  queries.notes.create.mockImplementation(async () => {
    queries.notes.getAll.mockResolvedValue([newNote, saved, older])
    return newNote
  })

  const user = userEvent.setup()
  render(<PatientInteractiveReportDialog record={patient} onClose={vi.fn()} />)
  const notes = within(screen.getByRole('region', { name: "Doctor's Notes" }))
  const historyTab = screen.getByRole('tab', { name: 'Notes' })
  await user.click(historyTab)
  const history = within(await screen.findByRole('list', { name: 'Note history' }))
  const savedRow = within(history.getByText('Saved provider note').closest('li')!)
  expect(savedRow.getByText('Saved provider note')).toHaveStyle({ fontWeight: '700' })
  expect(
    savedRow.getByText('Saved provider note').closest('li')?.querySelector('time'),
  ).toHaveAttribute('datetime', saved.createdAt)
  expect(savedRow.getByText('Nov 20, 11:02 AM')).toBeInTheDocument()
  expect(history.getByText('Nov 20, 2025, 11:02 AM')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Generate Report' }))
  await waitFor(() => expect(queries.createPdf).toHaveBeenCalled())
  expect(queries.createPdf.mock.calls[0]?.[0].notes).toContainEqual({
    spans: [{ text: 'Saved provider note', bold: true }],
    indent: 0,
    quote: false,
  })

  expect(history.queryByRole('button', { name: 'Note actions' })).not.toBeInTheDocument()
  expect(notes.queryByRole('button', { name: 'Save note' })).not.toBeInTheDocument()
  const providerEditor = await screen.findByRole('textbox', { name: 'Provider notes' })
  providerEditor.innerHTML = newNote.body
  const save = screen.getByRole('button', { name: 'Save note' })
  await waitFor(() => expect(save).toBeEnabled())
  await user.click(save)
  await waitFor(() => expect(queries.notes.create).toHaveBeenCalledWith(patient.id, newNote.body))
  expect(await history.findByText('Provider follow-up')).toBeInTheDocument()
  expect(queries.billing.createTime).not.toHaveBeenCalled()
  expect(queries.billing.createCommunication).not.toHaveBeenCalled()
  expect(queries.notes.update).not.toHaveBeenCalled()
  expect(queries.notes.remove).not.toHaveBeenCalled()
})
