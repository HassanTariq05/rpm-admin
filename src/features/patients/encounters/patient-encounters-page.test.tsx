import { useState } from 'react'
import axios, { type InternalAxiosRequestConfig } from 'axios'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { sampleReadings } from '@/features/device-readings/readings.fixtures'
import i18n from '@/i18n'
import { useAuthStore } from '@/stores/auth-store'
import type { RpmNote, RpmNoteDetail } from '@/services/reading-services/rpm-note-service'
import { PatientEncountersPage } from './patient-encounters-page'
import { type RpmEmailDraft, type RpmEmailDraftIdentity } from './encounter-email-contract'
import { readSectionFields, writeSectionFields } from './encounter-document'

const { client } = vi.hoisted(() => ({
  client: { current: null as ReturnType<typeof axios.create> | null },
}))
const patient = {
  id: 'patient-1',
  organisationId: 'org-1',
  firstName: 'Sample',
  lastName: 'Patient',
  email: 'sample@example.test',
  mrn: 'MRN-001',
  isActive: true,
}

vi.mock('@/lib/axios', () => ({ useApiClient: () => client.current }))
vi.mock('@/hooks/use-patients', () => ({
  usePatient: () => ({ data: patient, isPending: false }),
}))
vi.mock('@/hooks/use-users', () => ({
  useUsersByRoleName: () => ({
    data: [{ id: 'provider-1', name: 'Example Provider', organisationId: 'org-1' }],
  }),
}))

afterEach(async () => {
  cleanup()
  vi.unstubAllGlobals()
  sessionStorage.clear()
  useAuthStore.getState().auth.reset()
  await i18n.changeLanguage('en')
})

function setup(
  permissions: string[],
  openExisting = true,
  status: RpmNoteDetail['status'] = 'DRAFT',
  serverRunning = false,
  initialNote: Partial<RpmNoteDetail> = {},
  listNotes: RpmNote[] = [],
  listReady?: Promise<void>,
) {
  const auth = useAuthStore.getState().auth
  auth.setAccessToken('synthetic-token')
  auth.setUser({
    id: 'provider-1',
    name: 'Example Provider',
    email: 'provider@example.test',
    role: { id: 'provider-role', name: 'Provider' },
    organisationId: 'org-1',
    permissions,
  })
  const note: RpmNoteDetail = {
    id: 'note-1',
    patientId: patient.id,
    organisationId: 'org-1',
    providerId: 'provider-1',
    encounterDate: '2026-12-03T12:00:00Z',
    status,
    sections: status === 'AMENDED' ? [{ sectionType: 'subjective', content: 'Amended note.' }] : [],
    timeEntries: serverRunning ? [{ status: 'RUNNING', startedAt: '2026-12-03T12:00:00Z' }] : [],
    totalDurationSeconds: 0,
    ...initialNote,
  }
  let listed = listNotes
  const emailDrafts = new Map<RpmEmailDraftIdentity['type'], RpmEmailDraft>()
  const requests: InternalAxiosRequestConfig[] = []
  client.current = axios.create({
    adapter: async (config) => {
      requests.push(config)
      const path = config.url
      let data: unknown = note
      if (path === '/api/emr/readings/patient/patient-1')
        data = {
          readings: [
            { ...sampleReadings[0], recordedAt: '2026-12-01T12:00:00Z' },
            { ...sampleReadings[2], recordedAt: '2026-12-01T12:00:00Z' },
          ],
          page: 1,
          pageSize: 200,
          total: 2,
        }
      else if (path === '/emr/rpm/email-drafts') {
        if (config.method === 'get') {
          data = emailDrafts.get(config.params.type) ?? null
        } else {
          const fields = JSON.parse(config.data)
          const draft: RpmEmailDraft = {
            ...fields,
            id: `draft-${fields.type}`,
            status: 'DRAFT',
            updatedAt: new Date().toISOString(),
          }
          emailDrafts.set(draft.type, draft)
          data = draft
        }
      } else if (path === '/emr/rpm/patients/patient-1/notes') {
        await listReady
        data = { notes: listed }
      } else if (path === '/emr/rpm/notes/note-1' && config.method === 'delete') {
        listed = listed.filter(({ id }) => id !== 'note-1')
        data = { deleted: true }
      } else if (path === '/emr/rpm/notes' && config.method === 'post')
        data = { ...note, ...JSON.parse(config.data) }
      else if (path === '/emr/rpm/notes/note-1/time-summary') data = { totalDurationSeconds: 0 }
      else if (/\/sections\/(subjective|plan)$/.test(path ?? '') && config.method === 'put') {
        const sectionType = path?.split('/').at(-1)
        note.sections = [
          ...(note.sections ?? []).filter((section) => section.sectionType !== sectionType),
          { sectionType, ...JSON.parse(config.data) },
        ]
        note.status = 'IN_PROGRESS'
      } else if (path === '/emr/rpm/notes/note-1/complete') note.status = 'COMPLETED'
      else if (path === '/emr/rpm/notes/note-1/sign') {
        note.status = 'SIGNED'
        note.signedAt = '2026-12-03T13:00:00Z'
      } else if (path !== '/emr/rpm/notes/note-1')
        throw new Error('Unexpected test request: ' + path)
      if (path === '/emr/rpm/notes/note-1' && config.method === 'get') {
        data = {
          ...note,
          sections: note.sections?.map((section) => ({
            ...section,
            sectionType: section.sectionType.toUpperCase(),
          })),
        }
      }
      return { config, data: structuredClone(data), status: 200, statusText: 'OK', headers: {} }
    },
  })
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const routeTree = createRootRoute({
    component: function TestEncounterRoute() {
      const [id, setId] = useState(openExisting ? note.id : undefined)
      return <PatientEncountersPage patientId={patient.id} noteId={id} onOpen={setId} />
    },
  })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { note, requests, emailDrafts }
}

it('keeps a single localized skeleton until the encounter list is ready', async () => {
  await i18n.changeLanguage('es')
  let resolve!: () => void
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  setup(['patients.read'], false, 'DRAFT', false, {}, [], promise)

  const loading = await screen.findByRole('status', { name: 'Cargando consultas…' })
  expect(screen.getAllByRole('status')).toEqual([loading])
  expect(screen.queryByRole('heading', { name: 'Consultas de RPM' })).toBeNull()

  resolve()
  expect(await screen.findByRole('heading', { name: 'Consultas de RPM' })).toBeVisible()
  expect(screen.getByRole('heading', { name: 'Aún no hay consultas de RPM' })).toBeVisible()
  expect(screen.queryByRole('status', { name: 'Cargando consultas…' })).toBeNull()
})

it('shows the clinical note and section headings in Spanish', async () => {
  await i18n.changeLanguage('es')
  setup(['patients.read'])
  expect(await screen.findByRole('heading', { name: 'Nota clínica de RPM' })).toBeVisible()
  expect(screen.getByText('Evaluación')).toBeVisible()
})

it('opens signed-note emails, lets the user edit the draft, and sends the edited message', async () => {
  const { emailDrafts, requests } = setup(['patients.read', 'patients.update'], true, 'SIGNED')
  const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
    const payload = JSON.parse(String(init.body))
    if (payload.action === 'send') {
      const saved = emailDrafts.get('patientSummary')
      if (!saved) throw new Error('Missing saved draft')
      const draft = { ...saved, status: 'EMAIL_SENT' as const }
      emailDrafts.set('patientSummary', draft)
      return Response.json({ draft })
    }
    return Response.json({
      subject:
        payload.kind === 'avs'
          ? 'Visit summary from RPM'
          : 'RPM Summary for Sample Patient - MRN-001',
      body: '**Original draft.**',
    })
  })
  vi.stubGlobal('fetch', fetchMock)
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'After Visit Summary' }))
  const composer = await screen.findByRole('dialog', { name: 'After Visit Summary' })
  expect(within(composer).getByRole('textbox', { name: 'Recipient' })).toHaveValue(
    'sample@example.test',
  )
  expect(within(composer).getByRole('button', { name: 'Send email' })).toBeDisabled()
  expect(fetchMock).not.toHaveBeenCalled()
  const generateAvs = within(composer).getByRole('button', { name: 'Generate draft with AI' })
  await waitFor(() => expect(generateAvs).toBeEnabled())
  await user.click(generateAvs)
  const preview = await within(composer).findByTitle('Email preview')
  expect(preview.getAttribute('srcdoc')).toContain('<strong>Original draft.</strong>')
  expect(preview.getAttribute('srcdoc')).toContain('<strong>Example Provider</strong>')
  expect(preview.getAttribute('srcdoc')).toContain('<strong>MRN:</strong> MRN-001')
  await user.click(within(composer).getByRole('button', { name: 'Edit email' }))
  const message = within(composer).getByRole('textbox', { name: 'Email message' })
  expect((message as HTMLTextAreaElement).value).toContain(
    '**Original draft.**\n\nRegards,\n**Example Provider**',
  )
  await user.clear(message)
  await user.type(message, 'Reviewed message.')
  expect(within(composer).getByRole('button', { name: 'Send email' })).toBeDisabled()
  await user.click(within(composer).getByRole('button', { name: 'Save draft' }))
  await waitFor(() =>
    expect(within(composer).getByRole('button', { name: 'Send email' })).toBeEnabled(),
  )
  await user.type(within(composer).getByRole('textbox', { name: 'Email message' }), ' Updated.')
  await user.click(within(composer).getByRole('button', { name: 'Update draft' }))
  await waitFor(() =>
    expect(within(composer).getByRole('button', { name: 'Send email' })).toBeEnabled(),
  )
  expect(
    requests.find((req) => req.url === '/emr/rpm/email-drafts' && req.method === 'put'),
  ).toBeTruthy()
  await user.click(within(composer).getByRole('button', { name: 'Send email' }))
  const confirmation = await screen.findByRole('dialog', { name: 'Confirm email send' })
  expect(within(confirmation).getByText('sample@example.test')).toBeVisible()
  expect(
    fetchMock.mock.calls.some(([, init]) => JSON.parse(String(init.body)).action === 'send'),
  ).toBe(false)
  await user.click(within(confirmation).getByRole('button', { name: 'Confirm send' }))
  expect(await within(composer).findByText('Email Sent')).toBeVisible()
  expect(within(composer).queryByRole('button', { name: 'Send email' })).not.toBeInTheDocument()
  expect(within(composer).queryByRole('button', { name: 'Update draft' })).not.toBeInTheDocument()
  const sent = fetchMock.mock.calls.find(
    ([, init]) => JSON.parse(String(init.body)).action === 'send',
  )
  expect(JSON.parse(String(sent?.[1].body ?? '{}'))).toMatchObject({
    action: 'send',
    kind: 'avs',
    noteId: 'note-1',
    draftId: 'draft-patientSummary',
    updatedAt: emailDrafts.get('patientSummary')?.updatedAt,
  })
  await waitFor(() =>
    expect(within(composer).getAllByRole('button', { name: 'Close' }).at(-1)).toBeEnabled(),
  )
  await user.click(within(composer).getAllByRole('button', { name: 'Close' }).at(-1)!)
  await user.click(screen.getByRole('button', { name: 'Physician summary' }))
  const physician = await screen.findByRole('dialog', { name: 'Physician summary' })
  expect(within(physician).getByRole('textbox', { name: 'Recipient' })).toHaveValue('')
  const savePhysician = within(physician).getByRole('button', { name: 'Save draft' })
  await waitFor(() => expect(savePhysician).toBeEnabled())
  await user.click(savePhysician)
  const generatePhysician = within(physician).getByRole('button', {
    name: 'Generate draft with AI',
  })
  await waitFor(() => expect(generatePhysician).toBeEnabled())
  expect(emailDrafts.get('physicianSummary')).toMatchObject({
    recipient: null,
    emailSubject: null,
    emailBody: null,
    status: 'DRAFT',
  })
  expect(within(physician).getByRole('button', { name: 'Send email' })).toBeDisabled()
  await user.click(generatePhysician)
  await user.click(await within(physician).findByRole('button', { name: 'Edit email' }))
  expect(within(physician).getByRole('textbox', { name: 'Email subject' })).toHaveValue(
    'RPM Summary for Sample Patient - MRN-001',
  )
  const letter = within(physician).getByRole<HTMLTextAreaElement>('textbox', {
    name: 'Email message',
  })
  expect(letter.value).toContain('**Patient:** Sample Patient')
  expect(letter.value).toContain('**MRN:** MRN-001')
})

it('keeps both email actions hidden on completed notes until they are signed', async () => {
  setup(['patients.read', 'patients.update'], true, 'COMPLETED')
  await screen.findByRole('button', { name: 'Sign note' })
  expect(screen.queryByRole('button', { name: 'After Visit Summary' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Physician summary' })).not.toBeInTheDocument()
})

it('creates a draft from the encounter list and opens the new note', async () => {
  const { requests } = setup(['patients.read', 'patients.update'], false)
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'New encounter' }))
  const dialog = await screen.findByRole('dialog', { name: 'New RPM encounter' })
  await user.click(within(dialog).getByRole('button', { name: 'Create draft' }))
  await screen.findByRole('heading', { name: 'RPM clinical note' })
  const create = requests.find(({ url, method }) => url === '/emr/rpm/notes' && method === 'post')
  expect(JSON.parse(create?.data)).toEqual({
    patientId: patient.id,
    encounterDate: expect.any(String),
  })
})

it('saves SOAP content, completes, and waits for explicit confirmation before signing', async () => {
  const { note, requests } = setup(['patients.read', 'patients.update'], true, 'DRAFT', true)
  const user = userEvent.setup()
  const subjective = await screen.findByRole('textbox', { name: 'Patient-reported information' })
  expect(screen.getByText('Running', { exact: true })).toBeVisible()
  await user.type(subjective, 'Patient reports no changes.')
  expect(screen.getByRole('button', { name: 'Complete note' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Save draft' }))
  await waitFor(() => expect(note.sections?.[0]?.content).toBe('Patient reports no changes.'))
  await screen.findByText('Draft saved', { exact: true })
  expect(subjective).toHaveValue('Patient reports no changes.')
  const complete = screen.getByRole('button', { name: 'Complete note' })
  await waitFor(() => expect(complete).toBeEnabled())
  await user.click(complete)
  await user.click(await screen.findByRole('button', { name: 'Sign note' }))
  const dialog = await screen.findByRole('dialog', { name: 'Review and sign' })
  expect(within(dialog).getByText('Patient reports no changes.')).toBeVisible()
  expect(requests.some(({ url }) => url?.endsWith('/sign'))).toBe(false)
  await user.click(within(dialog).getByRole('button', { name: 'Confirm electronic signature' }))
  await screen.findByRole('button', { name: 'Amend note' })
  expect(screen.queryByText('Running', { exact: true })).not.toBeInTheDocument()
  expect(
    screen.queryByRole('textbox', { name: 'Patient-reported information' }),
  ).not.toBeInTheDocument()
  expect(requests.filter(({ url }) => url?.endsWith('/sign'))).toHaveLength(1)
})

it('renders encounters read-only without patient update permission', async () => {
  const { requests } = setup(['patients.read'])
  await screen.findByRole('heading', { name: 'RPM clinical note' })
  expect(screen.queryByRole('button', { name: 'Save draft' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Start timer' })).not.toBeInTheDocument()
  expect(requests.every(({ method }) => method === 'get')).toBe(true)
})

it('round-trips follow-up fields while editing multiline text and preserves legacy narrative', () => {
  const fields = {
    'Follow-up interval': 'Two weeks ',
    'Patient instructions': 'First line\n  Second line\n',
  }
  const content = writeSectionFields('Continue daily readings.', fields)
  expect(readSectionFields(content, Object.keys(fields))).toEqual({
    narrative: 'Continue daily readings.',
    fields,
  })
  expect(readSectionFields('Older note written in another client.', Object.keys(fields))).toEqual({
    narrative: 'Older note written in another client.',
    fields: {},
  })
})

it('opens signature review directly for an amended note', async () => {
  const { requests } = setup(['patients.read', 'patients.update'], true, 'AMENDED')
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Sign note' }))
  expect(screen.queryByRole('button', { name: 'Complete note' })).not.toBeInTheDocument()
  const dialog = await screen.findByRole('dialog', { name: 'Review and sign' })
  expect(within(dialog).getByText('Amended note.')).toBeVisible()
  expect(requests.every(({ method }) => method === 'get')).toBe(true)
})

it('disables manual minutes while the stopwatch runs and saves manual time in Plan', async () => {
  const { note, requests } = setup(['patients.read', 'patients.update'])
  const user = userEvent.setup()
  const input = await screen.findByRole('spinbutton', { name: 'Manual minutes' })
  const start = screen.getByRole('button', { name: 'Start timer' })
  expect(input).toBeEnabled()
  await user.click(start)
  expect(input).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Reset timer' }))
  expect(input).toBeEnabled()
  await user.click(start)
  await user.click(screen.getByRole('button', { name: 'Stop timer' }))
  expect(input).toBeEnabled()
  await user.type(input, '25')
  await user.click(screen.getByRole('button', { name: 'Add to Plan' }))
  await user.click(screen.getByRole('button', { name: 'Save draft' }))
  await waitFor(() =>
    expect(note.sections?.find(({ sectionType }) => sectionType === 'plan')?.content).toContain(
      'Encounter time: Manual entry · 00:25:00',
    ),
  )
  expect(requests.filter(({ method }) => method !== 'get')).toHaveLength(1)
  expect(requests.some(({ url }) => url?.includes('/time-entries/'))).toBe(false)
})

it('appends finalized on-device dictation directly to the connected field', async () => {
  const available = vi.fn().mockResolvedValue('available')
  const start = vi.fn()
  class SpeechRecognition {
    static available = available
    processLocally = false
    onresult?: (event: unknown) => void
    onend?: () => void
    start() {
      start(this.processLocally)
      this.onresult?.({
        resultIndex: 0,
        results: [{ isFinal: true, 0: { transcript: 'Follow up next week.' } }],
      })
      this.onresult?.({
        resultIndex: 1,
        results: [
          { isFinal: true, 0: { transcript: 'Follow up next week.' } },
          { isFinal: true, 0: { transcript: 'Check readings.' } },
          { isFinal: false, 0: { transcript: 'Interim text' } },
        ],
      })
      this.onend?.()
    }
    abort() {}
  }
  vi.stubGlobal('SpeechRecognition', SpeechRecognition)
  setup(['patients.read', 'patients.update'])
  const user = userEvent.setup()
  const field = await screen.findByRole('textbox', { name: 'Patient-reported information' })
  await user.type(field, 'Existing observation.')
  await user.click(within(field.closest('details')!).getByRole('button', { name: 'Dictate' }))
  await waitFor(() =>
    expect(field).toHaveValue('Existing observation. Follow up next week. Check readings.'),
  )
  expect(screen.queryByRole('button', { name: 'Insert dictation' })).not.toBeInTheDocument()
  expect(available).toHaveBeenCalledWith(expect.objectContaining({ processLocally: true }))
  expect(start).toHaveBeenCalledWith(true)
})

it('drafts both Assessment fields using only attached measurements and ICD-10 codes', async () => {
  const assessmentDraft = 'The attached reading is an isolated observation.'
  const planDraft = 'Consider confirming the pattern with additional home measurements.'
  const generate = vi
    .fn()
    .mockResolvedValueOnce({ ok: false, status: 503 })
    .mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ assessment: assessmentDraft, treatmentPlan: planDraft }),
    })
  vi.stubGlobal('fetch', generate)
  const { requests } = setup(
    ['patients.read', 'patients.update', 'interactive_report.read'],
    true,
    'DRAFT',
    false,
    {
      readings: [{ readingId: 1 }],
      sections: [
        {
          sectionType: 'assessment',
          content: writeSectionFields('Existing assessment.', {
            Diagnoses: '[Primary] I10 · Synthetic diagnosis label',
          }),
        },
      ],
    },
  )
  const user = userEvent.setup()
  await user.click(await screen.findByRole('heading', { name: 'Assessment' }))
  const assessment = screen.getByRole('textbox', { name: 'Assessment' })
  const treatment = screen.getByRole('textbox', { name: 'Treatment plan' })
  await user.type(treatment, 'Private clinician note.')
  const button = within(assessment.closest('details')!).getByRole('button', {
    name: 'Generate with AI',
  })
  await user.click(button)
  expect(await screen.findByText('The AI service is not configured.')).toBeVisible()
  await user.click(button)
  await screen.findByText('AI drafts added. Review both fields before saving.')
  expect(assessment).toHaveValue('Existing assessment.\n\n' + assessmentDraft)
  expect(treatment).toHaveValue('Private clinician note.\n\n' + planDraft)
  const body = generate.mock.calls[1]?.[1]?.body
  expect(JSON.parse(body)).toMatchObject({
    kind: 'assessment',
    diagnosisCodes: ['I10'],
    groups: [{ type: 'blood_pressure' }],
  })
  expect(body).not.toMatch(
    /pulse_ox|Synthetic diagnosis label|Private clinician note|Sample Patient|patient-1|provider-1|device-1|note-1/,
  )
  expect(requests.every(({ method }) => method === 'get')).toBe(true)
})

it('fills four Plan drafts with bullets and keeps follow-up date and interval', async () => {
  const draft = {
    plan: ['Continue tracking home readings.', 'Review the next set of readings.'],
    followUpInstructions: ['Bring the recorded measurements for review.'],
    recommendedActions: ['Review measurement technique with the care team.'],
    patientInstructions: ['Write down your readings as instructed.'],
  }
  const generate = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => draft })
  vi.stubGlobal('fetch', generate)
  const { note, requests } = setup(
    ['patients.read', 'patients.update', 'interactive_report.read'],
    true,
    'DRAFT',
    false,
    {
      readings: [{ readingId: 1 }],
      sections: [
        {
          sectionType: 'assessment',
          content: writeSectionFields('', { Diagnoses: '[Primary] I10 · Synthetic diagnosis' }),
        },
        {
          sectionType: 'plan',
          content: writeSectionFields('Existing plan.', {
            'Follow-up date': '2026-12-10',
            'Follow-up interval': 'One week',
            'Encounter time': 'Manual entry · 00:25:00',
          }),
        },
      ],
    },
  )
  const user = userEvent.setup()
  const heading = await screen.findByRole('heading', { name: /^Plan$/ })
  await user.click(heading)
  const plan = within(heading.closest('details')!)
  expect(plan.getByPlaceholderText('Describe what to review at follow-up')).toBeVisible()
  expect(plan.getByPlaceholderText('Record actions for the care team')).toBeVisible()
  expect(plan.getByPlaceholderText('Write instructions for the patient')).toBeVisible()
  await user.click(plan.getByRole('button', { name: 'Generate with AI' }))
  await plan.findByText('AI draft added. Review the Plan fields before saving.')
  expect(plan.getByRole('textbox', { name: 'Plan' })).toHaveValue(
    'Existing plan.\n• ' + draft.plan.join('\n• '),
  )
  expect(plan.getByRole('textbox', { name: 'Follow-up instructions' })).toHaveValue(
    '• ' + draft.followUpInstructions[0],
  )
  expect(plan.getByRole('textbox', { name: 'Recommended actions' })).toHaveValue(
    '• ' + draft.recommendedActions[0],
  )
  expect(plan.getByRole('textbox', { name: 'Patient instructions' })).toHaveValue(
    '• ' + draft.patientInstructions[0],
  )
  expect(requests.every(({ method }) => method === 'get')).toBe(true)
  const payload = generate.mock.calls[0]?.[1]?.body
  expect(JSON.parse(payload)).toMatchObject({
    kind: 'plan',
    diagnosisCodes: ['I10'],
    groups: [{ type: 'blood_pressure' }],
  })
  expect(payload).not.toMatch(/Existing plan|2026-12-10|One week|pulse_ox|Synthetic diagnosis/)
  await user.click(plan.getByRole('button', { name: 'Save section' }))
  await plan.findByText('Encounter time · Manual entry · 00:25:00')
  await waitFor(() => {
    const content = note.sections?.find(({ sectionType }) => sectionType === 'plan')?.content ?? ''
    const { fields } = readSectionFields(content, [
      'Follow-up date',
      'Follow-up interval',
      'Follow-up instructions',
      'Recommended actions',
      'Patient instructions',
      'Encounter time',
    ])
    expect(fields['Follow-up date']).toBe('2026-12-10')
    expect(fields['Follow-up interval']).toBe('One week')
    expect(fields['Follow-up instructions']).toBe('• ' + draft.followUpInstructions[0])
  })
})

it('toggles a reading by clicking either its checkbox square or its text', async () => {
  setup(['patients.read', 'patients.update', 'interactive_report.read'])
  const user = userEvent.setup()
  const heading = await screen.findByRole('heading', { name: 'Objective' })
  await user.click(heading)
  const objective = within(heading.closest('details')!)
  const checkbox = await objective.findByRole('checkbox', { name: /blood pressure/i })
  const row = checkbox.closest<HTMLElement>('[data-slot="checkbox-content"]')!
  const square = row.querySelector<HTMLElement>('[data-slot="checkbox-control"]')
  expect(square).toBeInTheDocument()
  await user.click(square!)
  expect(checkbox).toBeChecked()
  expect(objective.getByRole('button', { name: 'Attach readings (1)' })).toBeEnabled()
  await user.click(within(row).getByText(/blood pressure/i))
  expect(checkbox).not.toBeChecked()
  expect(objective.getByRole('button', { name: 'Attach readings' })).toBeDisabled()
})

it('shows an unsigned note without the candidate signer’s internal ID', async () => {
  const signerId = '11111111-2222-4333-8444-555555555555'
  setup(['patients.read', 'patients.update'], true, 'COMPLETED', false, {
    signatures: [{ signedBy: signerId, providerId: signerId }],
  })
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Sign note' }))
  const dialog = within(await screen.findByRole('dialog', { name: 'Review and sign' }))
  expect(dialog.getByText('Unsigned', { exact: true })).toBeVisible()
  expect(dialog.queryByText(new RegExp(signerId))).not.toBeInTheDocument()
})

it('requires confirmation to delete an unsigned draft and keeps signed notes in the encounter list', async () => {
  const draft: RpmNote = {
    id: 'note-1',
    patientId: patient.id,
    organisationId: 'org-1',
    providerId: 'provider-1',
    encounterDate: '2026-12-03T12:00:00Z',
    status: 'DRAFT',
  }
  const { requests } = setup(['patients.read', 'patients.update'], false, 'DRAFT', false, {}, [
    draft,
    { ...draft, id: 'signed-note', status: 'SIGNED', signedAt: '2026-12-03T13:00:00Z' },
  ])
  const user = userEvent.setup()
  const list = within(await screen.findByRole('region', { name: 'Encounter history' }))
  const action = list.getByRole('button', { name: /Delete draft from/ })
  await user.click(action)
  let dialog = within(await screen.findByRole('dialog', { name: 'Delete draft?' }))
  expect(requests.every(({ method }) => method === 'get')).toBe(true)
  await user.click(dialog.getByRole('button', { name: 'Cancel' }))
  await user.click(action)
  dialog = within(await screen.findByRole('dialog', { name: 'Delete draft?' }))
  await user.click(dialog.getByRole('button', { name: 'Delete draft' }))
  await waitFor(() =>
    expect(list.queryByRole('button', { name: /Delete draft from/ })).not.toBeInTheDocument(),
  )
  expect(list.getByText('Signed', { exact: true })).toBeVisible()
  expect(requests.filter(({ method }) => method === 'delete')).toEqual([
    expect.objectContaining({ url: '/emr/rpm/notes/note-1' }),
  ])
})
