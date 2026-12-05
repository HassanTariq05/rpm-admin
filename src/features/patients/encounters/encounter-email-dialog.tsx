import { useEffect, useRef, useState } from 'react'
import { Button, Chip, Input, Label, TextArea, TextField } from '@heroui/react'
import { Eye, Mail, Pencil, Save, Send, Sparkles, Stethoscope } from 'lucide-react'
import { toast } from 'sonner'
import { z } from 'zod'
import { isAxiosError } from 'axios'
import { RpmEmailDraftChangedError, useRpmEmailDraft } from '@/hooks/use-rpm-email-draft'
import { FormModal } from '@/app/components/administration/admin-ui'
import { translate as t, useAppTranslation } from '@/i18n'
import { useAuthStore } from '@/stores/auth-store'
import {
  encounterEmailBodyLimit,
  encounterEmailGenerated,
  encounterEmailPath,
  encounterEmailRequest,
  encounterEmailSent,
  encounterEmailSubjectLimit,
  encounterEmailTitles,
  rpmEmailDeliveryContent,
  rpmEmailDraftTypes,
  type RpmEmailDraftContent,
  type EncounterEmailKind,
  type RpmEmailDraft,
} from './encounter-email-contract'
import { renderEncounterEmail } from './encounter-email-template'

const errorText: Record<string, string> = {
  unauthorized: 'You do not have permission to send this encounter summary.',
  note_not_signed: 'Sign the note before preparing an email.',
  note_empty: 'The signed note has no SOAP content to summarize.',
  saved_draft_unavailable: 'The saved email draft is unavailable. Reload it and try again.',
  saved_draft_changed: 'The saved draft changed. Review the latest version before sending.',
  mail_status_unavailable:
    'The email was submitted, but its sent status could not be saved. Retry to complete the update.',
  ai_unconfigured: 'AI drafting has not been configured.',
  mail_unconfigured: 'Email delivery has not been configured.',
  mail_rejected: 'Resend rejected the email. Check the recipient and sender settings.',
}
type EmailFields = Record<keyof RpmEmailDraftContent, string>

export function EncounterEmailDialog({
  kind,
  patientId,
  noteId,
  initialRecipient,
  patientDisplayName,
  patientMrn,
  visitDate,
  providerDisplayName,
  onClose,
}: {
  kind: EncounterEmailKind
  patientId: string
  noteId: string
  initialRecipient?: string
  patientDisplayName: string
  patientMrn?: string
  visitDate: string
  providerDisplayName?: string
  onClose: () => void
}) {
  const { i18n } = useAppTranslation()
  const { query, save, recordDraft } = useRpmEmailDraft({
    patientId,
    clinicalNoteId: noteId,
    type: rpmEmailDraftTypes[kind],
  })
  const stored = query.data
  const sent = stored?.status === 'EMAIL_SENT'
  const [edited, setEdited] = useState<EmailFields>()
  const [preview, setPreview] = useState(true)
  const [error, setError] = useState('')
  const [pending, setPending] = useState<'generate' | 'send'>()
  const [awaitingSentStatus, setAwaitingSentStatus] = useState(false)
  const [confirming, setConfirming] = useState<RpmEmailDraft>()
  const requestRef = useRef<AbortController | null>(null)
  useEffect(() => () => requestRef.current?.abort(), [])

  const fields = (!sent && edited) || {
    recipient: stored ? (stored.recipient ?? '') : (initialRecipient ?? ''),
    emailSubject: stored?.emailSubject ?? '',
    emailBody: stored?.emailBody ?? '',
  }
  const { recipient, emailSubject: subject, emailBody: body } = fields
  const draftContent = {
    recipient: recipient.trim() || null,
    emailSubject: subject.trim() || null,
    emailBody: body.trim() || null,
  }
  const hasBody = !!body.trim()
  const changed =
    !stored ||
    draftContent.recipient !== (stored.recipient?.trim() || null) ||
    draftContent.emailSubject !== (stored.emailSubject?.trim() || null) ||
    draftContent.emailBody !== (stored.emailBody?.trim() || null)
  const readyToSend = rpmEmailDeliveryContent.safeParse(fields).success
  const busy = !!pending || save.isPending
  const locked = busy || query.isFetching || query.isError || sent || awaitingSentStatus
  const canSave = changed && !locked
  const canSend =
    !!stored && !sent && !changed && readyToSend && !query.isFetching && !query.isError && !busy

  function edit(field: keyof RpmEmailDraftContent, value: string) {
    setEdited({ recipient, emailSubject: subject, emailBody: body, [field]: value })
    setError('')
  }

  async function saveDraft() {
    if (!canSave || requestRef.current) return
    setError('')
    try {
      await save.mutateAsync({ content: draftContent, existing: stored ?? undefined })
      setEdited(undefined)
      toast.success(t(stored ? 'Email draft updated' : 'Draft saved'))
    } catch (error) {
      if (
        error instanceof RpmEmailDraftChangedError ||
        (isAxiosError(error) && error.response?.status === 409)
      ) {
        setEdited(undefined)
        setPreview(true)
        setError('A saved draft already exists or has changed. Review the latest version.')
      } else {
        setError('Unable to save the email draft. Try again.')
      }
    }
  }

  async function run(action: 'generate' | 'send') {
    if (requestRef.current || busy || (action === 'send' ? !canSend : locked || hasBody)) return
    const token = useAuthStore.getState().auth.accessToken
    const payload = encounterEmailRequest.safeParse(
      action === 'generate'
        ? { action, kind, noteId, language: i18n.resolvedLanguage === 'es' ? 'es' : 'en' }
        : { action, kind, noteId, draftId: stored?.id, updatedAt: stored?.updatedAt },
    )
    if (!token || !payload.success) return
    const controller = new AbortController()
    requestRef.current = controller
    setPending(action)
    setError('')
    const genericError =
      action === 'generate'
        ? 'Unable to generate the email draft. Try again.'
        : 'Unable to send the email. Try again.'
    try {
      const response = await fetch(encounterEmailPath, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload.data),
        signal: controller.signal,
      })
      const data: unknown = await response.json()
      if (controller.signal.aborted || useAuthStore.getState().auth.accessToken !== token) return
      if (!response.ok) {
        const failure = z.object({ error: z.string() }).safeParse(data)
        const code = failure.success ? failure.data.error : ''
        if (code === 'mail_status_unavailable') setAwaitingSentStatus(true)
        if (code === 'saved_draft_changed' || code === 'saved_draft_unavailable') {
          await query.refetch()
          setEdited(undefined)
        }
        setError(errorText[code] ?? genericError)
        return
      }
      if (action === 'generate') {
        const draft = encounterEmailGenerated.parse(data)
        const reference = [
          `**${t('Patient')}:** ${patientDisplayName}`,
          `**${t('MRN')}:** ${patientMrn || '—'}`,
          `**${t('Encounter date')}:** ${visitDate}`,
        ].join('\n')
        const provider = providerDisplayName?.trim().replace(/\s+/g, ' ') || t('RPM care team')
        const nextBody = `${reference}\n\n${draft.body}\n\n${t('Regards,')}\n**${provider}**`
        if (nextBody.length > encounterEmailBodyLimit) throw new Error(genericError)
        setEdited({ recipient, emailSubject: subject.trim() || draft.subject, emailBody: nextBody })
        setPreview(true)
      } else {
        setEdited(undefined)
        setPreview(true)
        await recordDraft(encounterEmailSent.parse(data).draft)
        toast.success(t('Email sent successfully!'))
      }
    } catch {
      if (!controller.signal.aborted) setError(genericError)
    } finally {
      if (!controller.signal.aborted) setPending(undefined)
      requestRef.current = null
    }
  }

  const Icon = kind === 'avs' ? Mail : Stethoscope
  return (
    <>
      <FormModal
        open
        title={encounterEmailTitles[kind]}
        dialogClassName="encounter-dialog encounter-dialog--email"
        headerIcon={<Icon size={20} />}
        headerAction={
          sent && (
            <Chip size="sm" variant="soft" color="success">
              <Chip.Label>{t('Email Sent')}</Chip.Label>
            </Chip>
          )
        }
        pending={busy}
        onClose={onClose}
        dismissOnBackdrop={false}
        cancelLabel={sent ? 'Close' : 'Cancel'}
        footerStart={
          !sent && (
            <p className="text-xs text-muted">
              {t('Review the message and verify the recipient before sending.')}
            </p>
          )
        }
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            {!sent && !hasBody && (
              <Button
                variant="outline"
                isDisabled={locked}
                isPending={pending === 'generate'}
                onPress={() => void run('generate')}
              >
                <Sparkles size={16} />
                {t('Generate draft with AI')}
              </Button>
            )}
            {!sent && !awaitingSentStatus && (
              <Button
                variant="outline"
                isPending={save.isPending}
                isDisabled={!canSave}
                onPress={() => void saveDraft()}
              >
                <Save size={16} />
                {t(stored ? 'Update draft' : 'Save draft')}
              </Button>
            )}
            {!sent && (
              <Button
                variant="primary"
                isPending={pending === 'send'}
                isDisabled={!canSend || pending === 'generate'}
                onPress={() => setConfirming(stored ?? undefined)}
              >
                <Send size={16} />
                {t(
                  pending === 'send'
                    ? 'Sending email…'
                    : awaitingSentStatus
                      ? 'Retry sent status'
                      : 'Send email',
                )}
              </Button>
            )}
          </div>
        }
      >
        <div className="encounter-email-layout">
          <div className="encounter-email-envelope">
            <TextField
              fullWidth
              type="email"
              autoComplete="off"
              value={recipient}
              onChange={(value) => edit('recipient', value)}
              isDisabled={locked}
            >
              <Label className="flex items-center gap-2">
                <Mail size={15} className="admin-icon-violet" aria-hidden="true" />
                {t('Recipient')}
              </Label>
              <Input placeholder={t('Enter recipient email')} maxLength={254} />
            </TextField>
            <TextField
              fullWidth
              value={subject}
              onChange={(value) => edit('emailSubject', value)}
              isDisabled={locked}
            >
              <Label>{t('Email subject')}</Label>
              <Input
                placeholder={t('The email subject will appear here')}
                maxLength={encounterEmailSubjectLimit}
              />
            </TextField>
            {query.isError && (
              <div role="alert" className="space-y-2">
                <p className="text-sm text-danger">{t('Unable to load the email draft.')}</p>
                <Button size="sm" variant="outline" onPress={() => void query.refetch()}>
                  {t('Try again')}
                </Button>
              </div>
            )}
            {error && (
              <p role="alert" className="text-sm text-danger">
                {t(error)}
              </p>
            )}
          </div>

          <div className="encounter-email-message">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium text-foreground">{t('Email message')}</p>
              {hasBody && (
                <div className="flex flex-wrap gap-1">
                  <Button
                    size="sm"
                    variant={preview ? 'secondary' : 'ghost'}
                    aria-pressed={preview}
                    isDisabled={busy}
                    onPress={() => setPreview(true)}
                  >
                    <Eye size={14} /> {t('Preview email')}
                  </Button>
                  {!sent && (
                    <Button
                      size="sm"
                      variant={preview ? 'ghost' : 'secondary'}
                      aria-pressed={!preview}
                      isDisabled={locked}
                      onPress={() => setPreview(false)}
                    >
                      <Pencil size={14} /> {t('Edit email')}
                    </Button>
                  )}
                </div>
              )}
            </div>
            {query.isPending || pending === 'generate' ? (
              <div role="status" className="encounter-email-generating text-muted">
                <span className="patient-report-summary-shimmer inline-flex items-center gap-2">
                  {t(pending === 'generate' ? 'Generating draft…' : 'Loading email draft…')}
                </span>
                <div aria-hidden="true" className="space-y-3 motion-safe:animate-pulse">
                  <div className="h-5 w-3/5 rounded bg-default" />
                  <div className="h-3 w-full rounded bg-default" />
                  <div className="h-3 w-4/5 rounded bg-default" />
                  <div className="mt-6 h-4 w-2/5 rounded bg-default" />
                  <div className="h-3 w-3/4 rounded bg-default" />
                </div>
              </div>
            ) : hasBody && (preview || sent) ? (
              <iframe
                title={t('Email preview')}
                sandbox=""
                srcDoc={renderEncounterEmail(subject, body).html}
                className="encounter-email-preview rounded-lg border border-border"
              />
            ) : (
              <TextField
                aria-label={t('Email message')}
                fullWidth
                value={body}
                onChange={(value) => edit('emailBody', value)}
                className="encounter-email-editor"
                isDisabled={locked}
              >
                <TextArea
                  maxLength={encounterEmailBodyLimit}
                  placeholder={t('The editable AI draft will appear here')}
                  className="resize-none"
                />
                {hasBody && (
                  <p slot="description" className="text-xs text-muted">
                    {t(
                      'Use ## for headings, - for bullets, **bold**, *italic*, and __underline__.',
                    )}
                  </p>
                )}
              </TextField>
            )}
          </div>
        </div>
      </FormModal>
      {confirming && (
        <FormModal
          open
          title="Confirm email send"
          dialogClassName="encounter-dialog encounter-dialog--confirmation"
          headerIcon={<Send size={20} />}
          pending={false}
          onClose={() => setConfirming(undefined)}
          dismissOnBackdrop={false}
          footer={
            <Button
              variant="primary"
              isDisabled={
                !canSend ||
                stored?.id !== confirming.id ||
                stored?.updatedAt !== confirming.updatedAt
              }
              onPress={() => {
                setConfirming(undefined)
                void run('send')
              }}
            >
              <Send size={16} />
              {t('Confirm send')}
            </Button>
          }
        >
          <dl className="encounter-dialog-summary space-y-3">
            <div>
              <dt className="text-xs text-muted">{t('Recipient')}</dt>
              <dd className="font-semibold text-foreground wrap-anywhere">
                {confirming.recipient}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">{t('Email subject')}</dt>
              <dd className="text-foreground wrap-anywhere">{confirming.emailSubject}</dd>
            </div>
          </dl>
        </FormModal>
      )}
    </>
  )
}
