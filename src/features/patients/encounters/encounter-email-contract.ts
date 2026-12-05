import { z } from 'zod'

export const encounterEmailPath = '/api/rpm-encounter-email'
export const encounterAvsSubject = 'Visit summary from RPM'
export const encounterEmailBodyLimit = 12_000
export const encounterEmailSubjectLimit = 160
export const encounterEmailRecipient = z.email().max(254)
export const encounterEmailTitles = {
  avs: 'After Visit Summary',
  physician: 'Physician summary',
}
export type EncounterEmailKind = keyof typeof encounterEmailTitles
export const rpmEmailDraftPath = '/emr/rpm/email-drafts'
export const rpmEmailDraftTypes = {
  avs: 'patientSummary',
  physician: 'physicianSummary',
} as const

const draftIdentity = z.object({
  patientId: z.string().min(1),
  clinicalNoteId: z.string().min(1),
  type: z.enum(['patientSummary', 'physicianSummary']),
})
export type RpmEmailDraftIdentity = z.infer<typeof draftIdentity>

const subject = z
  .string()
  .trim()
  .min(1)
  .max(encounterEmailSubjectLimit)
  .regex(/^[^\r\n]+$/)
const body = z.string().trim().min(1).max(encounterEmailBodyLimit)
export const rpmEmailDeliveryContent = z.object({
  recipient: z.string().trim().pipe(encounterEmailRecipient),
  emailSubject: subject,
  emailBody: body,
})
const draftContent = z.object({
  recipient: z.string().nullish(),
  emailSubject: z.string().nullish(),
  emailBody: z.string().nullish(),
})
export type RpmEmailDraftContent = z.infer<typeof draftContent>
export const rpmEmailDraft = draftIdentity.extend(draftContent.shape).extend({
  id: z.string().min(1),
  status: z.enum(['DRAFT', 'EMAIL_SENT']),
  updatedAt: z.string().min(1),
})
export type RpmEmailDraft = z.infer<typeof rpmEmailDraft>
export const rpmEmailDraftLookup = z.preprocess(
  (value) => (value == null || (typeof value === 'string' && !value.trim()) ? null : value),
  rpmEmailDraft.nullable(),
)
export const encounterEmailSent = z.object({
  draft: rpmEmailDraft.extend({ status: z.literal('EMAIL_SENT') }),
})
const context = z.object({
  noteId: z.string().min(1).max(200),
  kind: z.enum(['avs', 'physician']),
})

export const encounterEmailRequest = z.discriminatedUnion('action', [
  context.extend({ action: z.literal('generate'), language: z.enum(['en', 'es']) }),
  context.extend({
    action: z.literal('send'),
    draftId: z.string().min(1).max(200),
    updatedAt: z.string().min(1).max(100),
  }),
])

export const encounterEmailDraft = z.object({ subject, body })
export const encounterEmailGenerated = encounterEmailDraft
