import { useRef, useState } from 'react'
import { isAxiosError } from 'axios'
import { Button, Chip, Label, TextArea, TextField } from '@heroui/react'
import { getLocalTimeZone, parseDate, today } from '@internationalized/date'
import { useBlocker } from '@tanstack/react-router'
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  ClipboardPlus,
  FileCheck,
  FilePenLine,
  FileText,
  Mail,
  Plus,
  Save,
  Stethoscope,
  Trash2,
  TriangleAlert,
  UserRound,
} from 'lucide-react'
import { toast } from 'sonner'
import { AdminPageHeader } from '@/app/components/administration/admin-page'
import { FormModal, RequestState } from '@/app/components/administration/admin-ui'
import { BillingSelect } from '@/features/billing/billing-ui'
import { usePatient } from '@/hooks/use-patients'
import { useUsersByRoleName } from '@/hooks/use-users'
import { apiErrorMessage, organizationId } from '@/lib/administration'
import { translate as t, useAppTranslation } from '@/i18n'
import type { PatientRecord } from '@/services/patient-services/patient-services'
import {
  soapSections,
  type InputSource,
  type RpmNote,
  type RpmNoteDetail,
  type RpmNoteService,
  type SoapSection,
} from '@/services/reading-services/rpm-note-service'
import { patientName } from '../patients'
import {
  assessmentKeys,
  diagnosisCodeFromLine,
  elapsedTime,
  encounterDate,
  noteStatuses,
  planKeys,
  printableSection,
  readSectionFields,
  sectionTitles,
  writeSectionFields,
} from './encounter-document'
import {
  AssessmentFields,
  EncounterDateField,
  NoteText,
  PlanFields,
  SectionChevron,
  type SectionChange,
} from './encounter-fields'
import { EncounterObjective } from './encounter-objective'
import { EncounterLoading } from './encounter-loading'
import { EncounterEmailDialog } from './encounter-email-dialog'
import { encounterEmailTitles } from './encounter-email-contract'
import { EncounterPreview, StructuredNoteDetails } from './encounter-preview'
import { EncounterTime } from './encounter-time'
import { useEncounter, useEncounterList, useEncounterWrite, useEncounters } from './use-encounters'

type SectionDraft = { content: string; source: InputSource }
type ProviderOption = { id: string; label: string }

function encounterErrorMessage(error: unknown) {
  if (isAxiosError<{ error?: unknown }>(error)) {
    const detail = error.response?.data?.error
    if (typeof detail === 'string' && detail.trim()) return detail
  }
  return apiErrorMessage(error)
}

function Status({ status }: { status: RpmNote['status'] }) {
  return (
    <Chip
      size="sm"
      variant="soft"
      color={
        status === 'SIGNED'
          ? 'success'
          : status === 'COMPLETED'
            ? 'accent'
            : status === 'AMENDED'
              ? 'warning'
              : 'default'
      }
    >
      {t(noteStatuses[status])}
    </Chip>
  )
}

function CreateEncounter({
  patient,
  providers,
  onClose,
  onCreated,
}: {
  patient: PatientRecord
  providers: ProviderOption[]
  onClose: () => void
  onCreated: (id: string) => void
}) {
  const assigned = patient.providerId ?? patient.providerUserId
  const [providerId, setProviderId] = useState(typeof assigned === 'string' ? assigned : '')
  const [date, setDate] = useState(() => today(getLocalTimeZone()).toString())
  const [error, setError] = useState('')
  const write = useEncounterWrite(patient)
  const creating = useRef(false)
  const providerOptions =
    providerId && !providers.some(({ id }) => id === providerId)
      ? [{ id: providerId, label: providerId }, ...providers]
      : providers
  async function create() {
    if (creating.current || !date) return
    creating.current = true
    setError('')
    let created: RpmNote | undefined
    try {
      await write.mutateAsync(async (service) => {
        created = await service.create({
          patientId: patient.id,
          providerId: providerId || undefined,
          encounterDate:
            date === today(getLocalTimeZone()).toString()
              ? new Date().toISOString()
              : parseDate(date).toDate(getLocalTimeZone()).toISOString(),
        })
      })
      if (created) onCreated(created.id)
    } catch (error) {
      setError(encounterErrorMessage(error))
    } finally {
      creating.current = false
    }
  }
  return (
    <FormModal
      open
      title="New RPM encounter"
      dialogClassName="encounter-dialog"
      onClose={onClose}
      pending={write.isPending}
      headerIcon={<ClipboardPlus size={20} />}
      footer={
        <Button
          variant="primary"
          isPending={write.isPending}
          isDisabled={!date}
          onPress={() => void create()}
        >
          {t('Create draft')}
        </Button>
      }
    >
      <div className="encounter-dialog-summary flex min-w-0 items-center gap-3">
        <UserRound size={20} className="shrink-0 admin-icon-violet" aria-hidden="true" />
        <div className="min-w-0">
          <p className="font-semibold wrap-anywhere">{patientName(patient)}</p>
          {patient.mrn && (
            <p className="text-xs text-muted wrap-anywhere">
              {t('MRN')} · {patient.mrn}
            </p>
          )}
        </div>
      </div>
      <div className="grid min-w-0 items-start gap-4 sm:grid-cols-2">
        <EncounterDateField label="Encounter date" value={date} onChange={setDate} />
        <BillingSelect
          label="Provider"
          placeholder="Select provider"
          value={providerId}
          onChange={setProviderId}
          options={[{ id: '', label: t('Use service default') }, ...providerOptions]}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {t(error)}
        </p>
      )}
    </FormModal>
  )
}

function EncounterList({
  patient,
  providers,
  onOpen,
}: {
  patient: PatientRecord
  providers: ProviderOption[]
  onOpen: (id: string) => void
}) {
  const list = useEncounterList(patient)
  const { canWrite } = useEncounters(patient)
  const [creating, setCreating] = useState(false)
  const [draftToDelete, setDraftToDelete] = useState<RpmNote>()
  const [deleteError, setDeleteError] = useState('')
  const deletion = useEncounterWrite(patient)
  const deleting = useRef(false)

  async function deleteDraft() {
    if (!canWrite || !draftToDelete || deleting.current) return
    const draft = list.data?.find(({ id }) => id === draftToDelete.id)
    if (!draft || draft.status !== 'DRAFT' || draft.signedAt) {
      setDeleteError('This encounter is no longer an unsigned draft.')
      return
    }
    deleting.current = true
    setDeleteError('')
    try {
      await deletion.mutateAsync((service) => service.deleteDraft(draft.id))
      setDraftToDelete(undefined)
      toast.success(t('Draft deleted'))
    } catch (error) {
      setDeleteError(encounterErrorMessage(error))
    } finally {
      deleting.current = false
    }
  }

  if (list.isPending) return <EncounterLoading />

  return (
    <>
      <header className="encounter-list-header">
        <div className="encounter-list-identity">
          <span className="encounter-list-emblem" aria-hidden="true">
            <FileText size={25} strokeWidth={1.7} />
          </span>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t('RPM encounters')}</h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
              <p className="text-sm font-medium wrap-anywhere">{patientName(patient)}</p>
              {patient.mrn && (
                <p className="text-xs text-muted wrap-anywhere">
                  {t('MRN')} {patient.mrn}
                </p>
              )}
            </div>
          </div>
        </div>
        {canWrite && (
          <Button
            variant="primary"
            className="encounter-list-create w-fit"
            onPress={() => setCreating(true)}
          >
            <Plus size={16} />
            {t('New encounter')}
          </Button>
        )}
      </header>
      <RequestState pending={false} error={list.error} retry={() => void list.refetch()}>
        {!list.data?.length ? (
          <div className="encounter-card flex min-h-52 flex-col items-center justify-center gap-2 text-center">
            <FileText size={28} className="admin-icon-violet" />
            <h2 className="font-semibold">{t('No RPM encounters yet')}</h2>
            {canWrite && (
              <Button size="sm" variant="outline" onPress={() => setCreating(true)}>
                {t('Create an encounter')}
              </Button>
            )}
          </div>
        ) : (
          <section aria-label={t('Encounter history')} className="encounter-card encounter-list">
            <h2 className="encounter-list-heading text-sm font-semibold">
              {t('Encounter history')}
            </h2>
            <div className="encounter-list-columns" aria-hidden="true">
              <span>{t('Encounter date')}</span>
              <span>{t('Provider')}</span>
              <span>{t('Status')}</span>
            </div>
            <ul className="divide-y divide-border">
              {[...list.data]
                .sort((a, b) => Date.parse(b.encounterDate) - Date.parse(a.encounterDate))
                .map((note) => {
                  const date = encounterDate(note.encounterDate)
                  const provider = providerName(note, providers)
                  return (
                    <li key={note.id} className="encounter-list-row">
                      <Button
                        className="encounter-list-open"
                        variant="ghost"
                        onPress={() => onOpen(note.id)}
                      >
                        <span className="encounter-list-icon" aria-hidden="true">
                          <CalendarDays size={17} />
                        </span>
                        <span className="encounter-list-date min-w-0 text-start font-semibold">
                          {date}
                        </span>
                        <span className="encounter-list-provider min-w-0 text-start text-muted wrap-anywhere">
                          {provider === note.providerId ? t('Provider unavailable') : provider}
                        </span>
                        <span className="encounter-list-status">
                          <Status status={note.status} />
                        </span>
                        <ArrowUpRight
                          size={16}
                          className="shrink-0 text-muted"
                          aria-hidden="true"
                        />
                      </Button>
                      {canWrite && note.status === 'DRAFT' && !note.signedAt && (
                        <Button
                          isIconOnly
                          size="sm"
                          variant="danger-soft"
                          className="encounter-list-delete"
                          aria-label={t('Delete draft from {{value0}}', { value0: date })}
                          onPress={() => {
                            setDeleteError('')
                            setDraftToDelete(note)
                          }}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </Button>
                      )}
                    </li>
                  )
                })}
            </ul>
          </section>
        )}
      </RequestState>
      {draftToDelete && (
        <FormModal
          open
          title="Delete draft?"
          dialogClassName="encounter-dialog encounter-dialog--confirmation"
          headerIcon={<Trash2 size={20} />}
          pending={deletion.isPending}
          onClose={() => setDraftToDelete(undefined)}
          footer={
            <Button
              variant="danger"
              isPending={deletion.isPending}
              onPress={() => void deleteDraft()}
            >
              {t('Delete draft')}
            </Button>
          }
        >
          <p className="text-sm">
            {t('Delete the draft from {{value0}}? This action cannot be undone.', {
              value0: encounterDate(draftToDelete.encounterDate),
            })}
          </p>
          {deleteError && (
            <p role="alert" className="text-sm text-danger">
              {t(deleteError)}
            </p>
          )}
        </FormModal>
      )}
      {creating && (
        <CreateEncounter
          patient={patient}
          providers={providers}
          onClose={() => setCreating(false)}
          onCreated={onOpen}
        />
      )}
    </>
  )
}

function providerName(note: RpmNote, providers: ProviderOption[]) {
  return (
    note.providerName?.trim() ||
    (providers.find(({ id }) => id === note.providerId)?.label ?? note.providerId ?? '—')
  )
}

function NoteEditor({
  note,
  patient,
  providers,
}: {
  note: RpmNoteDetail
  patient: PatientRecord
  providers: ProviderOption[]
}) {
  const { canWrite } = useEncounters(patient)
  const write = useEncounterWrite(patient, note.id)
  const [drafts, setDrafts] = useState<Partial<Record<SoapSection, SectionDraft>>>({})
  const [feedback, setFeedback] = useState<{ error: boolean; message: string }>()
  const [busy, setBusy] = useState(false)
  const [dialog, setDialog] = useState<'preview' | 'sign' | 'amend' | 'avs' | 'physician'>()
  const [reason, setReason] = useState('')
  const submitting = useRef(false)
  const locked = !canWrite || note.status === 'SIGNED' || note.status === 'COMPLETED'
  const canComplete = canWrite && (note.status === 'DRAFT' || note.status === 'IN_PROGRESS')
  const canSign = canWrite && (note.status === 'COMPLETED' || note.status === 'AMENDED')
  const saved = new Map(
    note.sections?.map((section) => [section.sectionType, section.content ?? '']),
  )
  const dirty = soapSections.filter(
    (section) => drafts[section] && drafts[section]?.content !== (saved.get(section) ?? ''),
  )
  const content = (section: SoapSection) => drafts[section]?.content ?? saved.get(section) ?? ''
  const assessmentCodes = (
    readSectionFields(content('assessment'), assessmentKeys).fields.Diagnoses ?? ''
  )
    .split('\n')
    .filter(Boolean)
    .map(diagnosisCodeFromLine)
  const provider = providerName(note, providers)
  const change =
    (section: SoapSection): SectionChange =>
    (text, source) => {
      setFeedback(undefined)
      setDrafts((current) => ({
        ...current,
        [section]: {
          content: text,
          source: source ?? current[section]?.source ?? savedSource(note, section),
        },
      }))
    }

  const blocker = useBlocker({
    shouldBlockFn: () => !!dirty.length || busy,
    enableBeforeUnload: !!dirty.length || busy,
    withResolver: true,
  })

  async function perform(action: () => Promise<void>, message: string) {
    if (submitting.current || !canWrite) return false
    submitting.current = true
    setBusy(true)
    setFeedback(undefined)
    try {
      await action()
      setFeedback({ error: false, message })
      return true
    } catch (error) {
      setFeedback({ error: true, message: encounterErrorMessage(error) })
      return false
    } finally {
      setBusy(false)
      submitting.current = false
    }
  }

  function submit(operation: (service: RpmNoteService) => Promise<unknown>, message: string) {
    return perform(async () => {
      await write.mutateAsync(operation)
    }, message)
  }

  function save(sections: SoapSection[]) {
    return perform(async () => {
      for (const section of sections) {
        const draft = drafts[section]
        if (!draft) continue
        await write.mutateAsync(async (service) => {
          await service.saveSection(note.id, section, draft.content, draft.source)
          return { sectionType: section, content: draft.content, inputSource: draft.source }
        })
        setDrafts((current) => {
          if (current[section] !== draft) return current
          const next = { ...current }
          delete next[section]
          return next
        })
      }
    }, 'Draft saved')
  }

  return (
    <>
      <AdminPageHeader
        icon={FileText}
        eyebrow="Remote Patient Monitoring"
        title="RPM clinical note"
        description={patientName(patient)}
        actions={
          <>
            <Button
              size="sm"
              variant="outline"
              onPress={() => setDialog('preview')}
              isDisabled={busy}
            >
              <FileText size={15} />
              {t('Preview note')}
            </Button>
            {canWrite && note.status === 'SIGNED' && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  isDisabled={busy}
                  onPress={() => setDialog('avs')}
                >
                  <Mail size={15} />
                  {t(encounterEmailTitles.avs)}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  isDisabled={busy}
                  onPress={() => setDialog('physician')}
                >
                  <Stethoscope size={15} />
                  {t(encounterEmailTitles.physician)}
                </Button>
              </>
            )}
            {!locked && (
              <Button
                size="sm"
                variant="primary"
                isPending={busy}
                isDisabled={!dirty.length}
                onPress={() => void save(dirty)}
              >
                <Save size={15} />
                {t('Save draft')}
              </Button>
            )}
            {canComplete && (
              <Button
                size="sm"
                variant="outline"
                isDisabled={
                  !!dirty.length ||
                  busy ||
                  !soapSections.some((section) => !!content(section).trim())
                }
                onPress={() =>
                  void submit((service) => service.complete(note.id), 'Note completed')
                }
              >
                <FileCheck size={15} />
                {t('Complete note')}
              </Button>
            )}
            {canSign && (
              <Button
                size="sm"
                variant="primary"
                isDisabled={busy || !!dirty.length}
                onPress={() => {
                  setFeedback(undefined)
                  setDialog('sign')
                }}
              >
                <FilePenLine size={15} />
                {t('Sign note')}
              </Button>
            )}
            {canWrite && note.status === 'SIGNED' && (
              <Button
                size="sm"
                variant="outline"
                isDisabled={busy}
                onPress={() => {
                  setReason('')
                  setDialog('amend')
                }}
              >
                {t('Amend note')}
              </Button>
            )}
          </>
        }
      />
      <div className="encounter-card flex flex-wrap items-center justify-between gap-3">
        <dl className="flex flex-wrap items-start gap-x-6 gap-y-2 text-sm">
          <div>
            <dt className="text-xs text-muted">{t('MRN')}</dt>
            <dd className="font-semibold break-all">{patient.mrn || patient.id}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{t('Date of birth')}</dt>
            <dd>{patient.dob?.slice(0, 10) || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{t('Encounter date')}</dt>
            <dd>{encounterDate(note.encounterDate)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{t('Provider')}</dt>
            <dd className="break-all">{provider}</dd>
          </div>
          {note.signedAt && (
            <div>
              <dt className="text-xs text-muted">{t('Signed')}</dt>
              <dd>{encounterDate(note.signedAt)}</dd>
            </div>
          )}
        </dl>
        <Status status={note.status} />
      </div>
      <div
        role={feedback?.error ? 'alert' : 'status'}
        className={feedback?.error ? 'text-sm text-danger' : 'text-xs text-muted'}
      >
        {t(busy ? 'Saving…' : (feedback?.message ?? (dirty.length ? 'Unsaved changes' : 'Saved')))}
      </div>
      <div className="encounter-workspace">
        <aside className="encounter-timer">
          <EncounterTime
            patient={patient}
            note={note}
            locked={locked}
            pending={busy}
            onAddTime={(seconds, source) => {
              const { narrative, fields } = readSectionFields(content('plan'), planKeys)
              const line = [
                t(source === 'manual' ? 'Manual entry' : 'Timer entry'),
                elapsedTime(seconds),
                encounterDate(new Date().toISOString()),
              ].join(' · ')
              change('plan')(
                writeSectionFields(narrative, {
                  ...fields,
                  'Encounter time': [fields['Encounter time'], line].filter(Boolean).join('\n'),
                }),
              )
            }}
          />
        </aside>
        <div className="encounter-sections min-w-0 space-y-3">
          {soapSections.map((section) => (
            <details
              key={section}
              open={section === 'subjective'}
              className="encounter-card encounter-section group"
            >
              <summary>
                <span
                  className={`encounter-letter encounter-letter--${section}`}
                  aria-hidden="true"
                >
                  {section.charAt(0).toUpperCase()}
                </span>
                <h2 className="font-semibold">{t(sectionTitles[section])}</h2>
                {dirty.includes(section) && (
                  <span className="text-xs text-muted">{t('Unsaved')}</span>
                )}
                <SectionChevron />
              </summary>
              <div className="space-y-3 border-t border-border p-3 sm:p-4">
                <fieldset disabled={busy} className="min-w-0 space-y-3">
                  {locked ? (
                    <p className="text-sm wrap-anywhere whitespace-pre-wrap">
                      {printableSection(content(section)) || '—'}
                    </p>
                  ) : section === 'assessment' ? (
                    <AssessmentFields
                      patient={patient}
                      note={note}
                      value={content(section)}
                      onChange={change(section)}
                    />
                  ) : section === 'plan' ? (
                    <PlanFields
                      note={note}
                      codes={assessmentCodes}
                      value={content(section)}
                      onChange={change(section)}
                    />
                  ) : (
                    <NoteText
                      label={
                        section === 'subjective'
                          ? 'Patient-reported information'
                          : 'Objective observations'
                      }
                      placeholder={
                        section === 'subjective'
                          ? 'Symptoms, health changes, and medication adherence'
                          : 'Document observations from monitoring'
                      }
                      value={content(section)}
                      onChange={change(section)}
                      dictation
                    />
                  )}
                  {section === 'objective' && (
                    <EncounterObjective
                      note={note}
                      locked={locked}
                      pending={busy}
                      onAttach={(ids) =>
                        submit((service) => service.attach(note.id, ids), 'Readings attached')
                      }
                      onAcceptSummary={(summary) =>
                        change('objective')(
                          [content('objective'), summary].filter(Boolean).join('\n\n'),
                          'AI',
                        )
                      }
                    />
                  )}
                  {section === 'assessment' && <StructuredNoteDetails note={note} />}
                </fieldset>
                {!locked && (
                  <div className="flex justify-end border-t border-border pt-3">
                    <Button
                      size="sm"
                      variant="outline"
                      isDisabled={busy || !dirty.includes(section)}
                      onPress={() => void save([section])}
                    >
                      <Save size={14} />
                      {t('Save section')}
                    </Button>
                  </div>
                )}
              </div>
            </details>
          ))}
        </div>
      </div>
      {canWrite && note.status === 'SIGNED' && (dialog === 'avs' || dialog === 'physician') && (
        <EncounterEmailDialog
          key={dialog}
          kind={dialog}
          patientId={patient.id}
          noteId={note.id}
          initialRecipient={dialog === 'avs' ? patient.email?.trim() : undefined}
          patientDisplayName={patientName(patient)}
          patientMrn={patient.mrn?.trim()}
          visitDate={encounterDate(note.encounterDate)}
          providerDisplayName={[provider, note.signatures?.at(-1)?.providerName].find(
            (value): value is string =>
              typeof value === 'string' &&
              !!value.trim() &&
              value !== '—' &&
              value !== note.providerId,
          )}
          onClose={() => setDialog(undefined)}
        />
      )}
      {(dialog === 'preview' || dialog === 'sign') && (
        <EncounterPreview
          patient={patient}
          note={note}
          provider={provider}
          signing={dialog === 'sign'}
          error={feedback?.error ? feedback.message : undefined}
          pending={busy}
          sections={{
            subjective: content('subjective'),
            objective: content('objective'),
            assessment: content('assessment'),
            plan: content('plan'),
          }}
          onClose={() => setDialog(undefined)}
          onSign={() => {
            if (dialog !== 'sign' || dirty.length || !canSign) return
            void submit((service) => service.sign(note.id), 'Note signed').then((ok) => {
              if (ok) setDialog(undefined)
            })
          }}
        />
      )}
      {dialog === 'amend' && (
        <FormModal
          open
          title="Amend signed note"
          dialogClassName="encounter-dialog"
          headerIcon={<FilePenLine size={20} />}
          pending={busy}
          onClose={() => setDialog(undefined)}
          footer={
            <Button
              variant="primary"
              isDisabled={!reason.trim()}
              isPending={busy}
              onPress={() => {
                void submit(
                  (service) => service.amend(note.id, reason.trim()),
                  'Amendment opened',
                ).then((ok) => {
                  if (ok) setDialog(undefined)
                })
              }}
            >
              {t('Start amendment')}
            </Button>
          }
        >
          <TextField value={reason} onChange={setReason} isRequired>
            <Label>{t('Reason for amendment')}</Label>
            <TextArea rows={3} placeholder={t('Enter the reason for this amendment')} />
          </TextField>
          {feedback?.error && (
            <p role="alert" className="text-sm text-danger">
              {t(feedback.message)}
            </p>
          )}
        </FormModal>
      )}
      {blocker.status === 'blocked' && (
        <FormModal
          open
          title="Leave encounter?"
          dialogClassName="encounter-dialog encounter-dialog--confirmation"
          headerIcon={<TriangleAlert size={20} />}
          pending={busy}
          onClose={() => blocker.reset()}
          cancelLabel="Keep editing"
          footer={
            <Button variant="danger" isDisabled={busy} onPress={() => blocker.proceed()}>
              {t('Discard changes')}
            </Button>
          }
        >
          <p className="text-sm text-muted">
            {t('Unsaved documentation will be lost if you leave.')}
          </p>
        </FormModal>
      )}
    </>
  )
}

function savedSource(note: RpmNoteDetail, section: SoapSection): InputSource {
  return note.sections?.find((item) => item.sectionType === section)?.inputSource ?? 'MANUAL'
}

function EncounterDetail({
  patient,
  providers,
  id,
  onBack,
}: {
  patient: PatientRecord
  providers: ProviderOption[]
  id: string
  onBack: () => void
}) {
  const detail = useEncounter(patient, id)
  if (detail.isPending) return <EncounterLoading detail />
  return (
    <>
      <Button size="sm" variant="ghost" className="w-fit" onPress={onBack}>
        <ArrowLeft size={15} />
        {t('All encounters')}
      </Button>
      {detail.data ? (
        <NoteEditor
          key={detail.data.id}
          patient={patient}
          note={detail.data}
          providers={providers}
        />
      ) : (
        <RequestState pending={false} error={detail.error} retry={() => void detail.refetch()}>
          {null}
        </RequestState>
      )}
    </>
  )
}

function EncounterWorkspace({
  patient,
  id,
  onOpen,
}: {
  patient: PatientRecord
  id?: string
  onOpen: (id?: string) => void
}) {
  const { allowed } = useEncounters(patient)
  const providers = useUsersByRoleName('Provider', allowed)
  const options = (providers.data ?? [])
    .filter(
      (provider) => patient.organisationId && organizationId(provider) === patient.organisationId,
    )
    .map(({ id, name, email }) => ({ id, label: name?.trim() || email || id }))
  if (!allowed)
    return (
      <p role="alert" className="encounter-card">
        {t('You do not have access to this patient’s encounters.')}
      </p>
    )
  return id ? (
    <EncounterDetail
      key={id}
      id={id}
      patient={patient}
      providers={options}
      onBack={() => onOpen()}
    />
  ) : (
    <EncounterList patient={patient} providers={options} onOpen={onOpen} />
  )
}

export function PatientEncountersPage({
  patientId,
  noteId,
  onOpen,
}: {
  patientId: string
  noteId?: string
  onOpen: (id?: string) => void
}) {
  useAppTranslation()
  const patient = usePatient(patientId)
  if (patient.isPending) return <EncounterLoading detail={!!noteId} />
  return (
    <RequestState pending={false} error={patient.error} retry={() => void patient.refetch()}>
      {patient.data && (
        <EncounterWorkspace
          key={patient.data.id}
          patient={patient.data}
          id={noteId}
          onOpen={onOpen}
        />
      )}
    </RequestState>
  )
}
