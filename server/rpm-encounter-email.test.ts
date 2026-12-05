import { afterEach, expect, it, vi } from 'vitest'
import { handleRpmEncounterEmail } from './rpm-encounter-email'
import { encounterEmailGenerated } from '../src/features/patients/encounters/encounter-email-contract'

const env = {
  OPENAI_API_KEY: 'test-ai',
  RESEND_API_KEY: 'test-resend',
  RPM_EMAIL_FROM: 'RPM <sender@example.test>',
  VITE_API_BASE_URL: 'https://gateway.example.test/api',
}
const context = { noteId: 'note-1', kind: 'avs' }
const assistantDraft = { subject: 'Your visit summary', body: 'Keep recording your readings.' }

function request(body: object) {
  return new Request('https://app.example.test/api/rpm-encounter-email', {
    method: 'POST',
    headers: { Authorization: 'Bearer synthetic-token' },
    body: JSON.stringify(body),
  })
}

function setup() {
  const note = {
    id: 'note-1',
    patientId: 'patient-1',
    organisationId: 'org-1',
    status: 'SIGNED',
    signedAt: '2026-12-05T04:00:00Z',
    sections: [
      { sectionType: 'SUBJECTIVE', content: 'Alex Rivera gave email alex@example.test.' },
      { sectionType: 'PLAN', content: 'Continue recording blood pressure. Review in one week.' },
    ],
  }
  const savedDraft = {
    id: 'draft-1',
    patientId: 'patient-1',
    clinicalNoteId: 'note-1',
    type: 'patientSummary',
    status: 'DRAFT',
    updatedAt: '2026-12-05T04:01:00Z',
    recipient: 'delivered@resend.dev',
    emailSubject: 'Edited subject',
    emailBody:
      '## Next steps\n- **Record** your *readings*.\n- __Follow up__\n<img src=x onerror=alert(1)>',
  }
  let markedSent = 0
  const user = {
    id: 'user-1',
    organisationId: 'org-1',
    permissions: ['patients.read', 'patients.update'],
  }
  const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
    if (!new Headers(init.headers).has('Authorization')) throw new Error('Missing authorization')
    if (url.includes('/emr/rpm/email-drafts?')) return Response.json(savedDraft)
    if (url.endsWith('/emr/rpm/email-drafts/draft-1') && init.method === 'PATCH') {
      expect(JSON.parse(String(init.body))).toEqual({ status: 'EMAIL_SENT' })
      markedSent += 1
      savedDraft.status = 'EMAIL_SENT'
      return Response.json(savedDraft)
    }
    if (url.endsWith('/auth/me')) return Response.json({ user })
    if (url.endsWith('/emr/rpm/notes/note-1')) return Response.json(note)
    if (url.endsWith('/patients/patient-1'))
      return Response.json({
        id: 'patient-1',
        firstName: 'Alex',
        lastName: 'Rivera',
        mrn: 'MRN-001',
        organisationId: 'org-1',
      })
    if (url === 'https://api.openai.com/v1/responses')
      return Response.json({
        status: 'completed',
        output: [{ content: [{ type: 'output_text', text: JSON.stringify(assistantDraft) }] }],
      })
    if (url === 'https://api.resend.com/emails') return Response.json({ id: 'email-1' })
    throw new Error('Unexpected URL')
  })
  vi.stubGlobal('fetch', fetchMock)
  const providerCalls = () => fetchMock.mock.calls.filter(([url]) => url.startsWith('https://api.'))
  const generate = (kind = 'avs') =>
    handleRpmEncounterEmail(request({ ...context, kind, action: 'generate', language: 'es' }), env)
  return { savedDraft, note, user, providerCalls, generate, markedSent: () => markedSent }
}

afterEach(() => vi.unstubAllGlobals())

it('generates from signed SOAP only and sends the clinician-edited email through Resend', async () => {
  const { generate, providerCalls, savedDraft, markedSent } = setup()
  const generation = await generate()
  expect(generation.status).toBe(200)
  const draft = encounterEmailGenerated.parse(await generation.json())
  expect(draft).toMatchObject({ ...assistantDraft, subject: 'Visit summary from RPM' })
  const ai = JSON.parse(String(providerCalls()[0][1].body))
  expect(ai.instructions).toContain('everyday language')
  expect(ai.instructions).toContain('Write in Spanish.')
  expect(ai.input).toContain('Continue recording blood pressure')
  for (const identifier of ['Alex', 'Rivera', 'alex@example.test', 'patient-1', 'note-1'])
    expect(ai.input).not.toContain(identifier)
  expect(providerCalls()).toHaveLength(1)

  const send = () =>
    handleRpmEncounterEmail(
      request({
        ...context,
        action: 'send',
        draftId: savedDraft.id,
        updatedAt: savedDraft.updatedAt,
      }),
      env,
    )
  expect(await (await send()).json()).toEqual({ draft: { ...savedDraft, status: 'EMAIL_SENT' } })
  expect(markedSent()).toBe(1)
  const [, [url, mail]] = providerCalls()
  expect(url).toBe('https://api.resend.com/emails')
  const email = JSON.parse(String(mail.body))
  expect(email).toMatchObject({
    from: env.RPM_EMAIL_FROM,
    to: [savedDraft.recipient],
    subject: savedDraft.emailSubject,
    text: 'Next steps\n- Record your readings.\n- Follow up\n<img src=x onerror=alert(1)>',
  })
  expect(email.html).toContain('<strong>Record</strong> your <em>readings</em>')
  expect(email.html).toContain('<u>Follow up</u>')
  expect(email.html).toContain('&lt;img src=x onerror=alert(1)&gt;')
  expect(email.html).not.toContain('<img')
  await send()
  expect(providerCalls()).toHaveLength(2)
  expect(markedSent()).toBe(1)
})

it('uses clinician-facing instructions and requires the latest saved draft revision', async () => {
  const { generate, providerCalls, savedDraft } = setup()
  const { subject } = encounterEmailGenerated.parse(await (await generate('physician')).json())
  expect(subject).toBe('RPM Summary for Alex Rivera - MRN-001')
  expect(JSON.parse(String(providerCalls()[0][1].body)).instructions).toContain(
    'professional letter',
  )
  savedDraft.type = 'physicianSummary'
  const response = await handleRpmEncounterEmail(
    request({
      ...context,
      kind: 'physician',
      action: 'send',
      draftId: savedDraft.id,
      updatedAt: 'older-revision',
    }),
    env,
  )
  expect(response.status).toBe(409)
  expect(await response.json()).toEqual({ error: 'saved_draft_changed' })
  expect(providerCalls()).toHaveLength(1)
})

it('blocks unsigned, cross-organization, and read-only requests before calling any provider', async () => {
  const { note, user, generate, providerCalls } = setup()
  note.status = 'COMPLETED'
  const unsigned = await generate()
  expect(unsigned.status).toBe(409)
  expect(await unsigned.json()).toEqual({ error: 'note_not_signed' })
  note.status = 'SIGNED'
  user.organisationId = 'another-org'
  expect((await generate()).status).toBe(403)
  user.organisationId = 'org-1'
  user.permissions = ['patients.read']
  expect((await generate()).status).toBe(403)
  expect(providerCalls()).toHaveLength(0)
})
