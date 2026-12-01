import { lazy, Suspense, useState, type ReactNode } from 'react'
import { Button, Tabs } from '@heroui/react'
import { Activity, ClipboardPenLine, FileText, Loader2 } from 'lucide-react'
import { FormikProvider, useFormik } from 'formik'
import { translate as t, useAppTranslation } from '@/i18n'
import { useProviderNoteActions, type useProviderNotes } from '@/hooks/use-provider-notes'
import { patientErrorMessage } from '../patients'
import { providerNoteHistoryTimestamp, providerNoteLines } from '../report-notes'
import { PatientReportActivity } from './patient-report-activity'

const PatientNotesEditor = lazy(() =>
  import('./patient-notes-editor').then((module) => ({ default: module.PatientNotesEditor })),
)

export type DoctorNotesValues = { notes: string }

export function PatientDoctorNotes({
  patientId,
  organisationId,
  history,
  canManage,
  billingLog,
  generatingSummary = false,
  summaryWarning,
}: {
  patientId: string
  organisationId?: string
  history: ReturnType<typeof useProviderNotes>
  canManage: boolean
  billingLog?: (editor: ReactNode) => ReactNode
  generatingSummary?: boolean
  summaryWarning?: string
}) {
  useAppTranslation()
  const [tab, setTab] = useState('logging')
  const notes = history.data ?? []
  const actions = useProviderNoteActions(patientId)
  const providerForm = useFormik<DoctorNotesValues>({
    initialValues: { notes: '' },
    onSubmit: async ({ notes }, { resetForm }) => {
      if (!canManage || !providerNoteLines(notes).length) return
      try {
        await actions.mutateAsync({ type: 'create', body: notes })
        resetForm()
      } catch {
        // Keep the draft available for retry.
      }
    },
  })
  const editor = (
    <Suspense
      fallback={
        <p role="status" className="text-sm text-muted">
          {t('Loading editor…')}
        </p>
      }
    >
      <PatientNotesEditor
        label="Doctor's Notes"
        showLabel={false}
        showIcon={false}
        generatingSummary={generatingSummary}
      />
    </Suspense>
  )

  return (
    <aside className="patient-report-notes-panel" aria-label={t("Doctor's Notes")}>
      <Tabs
        className="patient-report-sidebar-tabs"
        selectedKey={tab}
        onSelectionChange={(key) => setTab(String(key))}
      >
        <Tabs.List aria-label={t("Doctor's Notes")} className="patient-report-sidebar-tab-list">
          <Tabs.Tab id="logging">
            <ClipboardPenLine size={15} aria-hidden />
            {t('Logging')}
          </Tabs.Tab>
          <Tabs.Tab id="activity">
            <Activity size={15} aria-hidden />
            {t('Activity')}
          </Tabs.Tab>
          <Tabs.Tab id="notes">
            <FileText size={15} aria-hidden />
            {t('Notes')}
          </Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel id="activity" className="patient-report-sidebar-view">
          {tab === 'activity' && (
            <PatientReportActivity patientId={patientId} organisationId={organisationId} />
          )}
        </Tabs.Panel>
        <Tabs.Panel id="notes" className="patient-report-sidebar-view">
          <div className="patient-report-provider-notes">
            <section aria-label={t('Note history')} className="patient-report-notes-history">
              {history.isLoading && (
                <p role="status" className="text-sm text-muted">
                  {t('Loading note history…')}
                </p>
              )}
              {history.isError && (
                <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-danger">
                  <p>{t('Could not load note history.')}</p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    isPending={history.isFetching}
                    onPress={() => void history.refetch()}
                  >
                    {t('Try again')}
                  </Button>
                </div>
              )}
              {history.isSuccess && !notes.length && (
                <div className="flex min-h-16 flex-1 items-center justify-center gap-1.5 text-center text-xs text-muted">
                  <span className="rounded-full bg-surface-muted p-1.5">
                    <FileText size={14} className="admin-icon-violet" aria-hidden="true" />
                  </span>
                  <p>{t('No saved notes yet.')}</p>
                </div>
              )}
              {!!notes.length && (
                <ul aria-label={t('Note history')} className="patient-report-notes-list">
                  {notes.map((note) => (
                    <li key={note.id} className="patient-report-note">
                      <div className="text-sm leading-relaxed text-foreground wrap-anywhere">
                        {providerNoteLines(note.body).map(({ spans, quote, indent }, line) => (
                          <p
                            key={line}
                            className={quote ? 'italic text-muted' : undefined}
                            style={{ paddingInlineStart: `${indent}em` }}
                          >
                            {spans.map(({ text, bold, italic, underline, strike }, span) => (
                              <span
                                key={span}
                                className="whitespace-pre-wrap"
                                style={{
                                  fontWeight: bold ? 700 : undefined,
                                  fontStyle: italic ? 'italic' : undefined,
                                  textDecoration:
                                    [underline && 'underline', strike && 'line-through']
                                      .filter(Boolean)
                                      .join(' ') || undefined,
                                }}
                              >
                                {text}
                              </span>
                            ))}
                            {!spans.length && <br />}
                          </p>
                        ))}
                      </div>
                      <NoteHistoryTime value={note.createdAt} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
            {canManage && (
              <section
                className="patient-report-notes patient-report-provider-editor"
                aria-label={t('Provider notes')}
              >
                <FormikProvider value={providerForm}>
                  <Suspense
                    fallback={
                      <p role="status" className="text-sm text-muted">
                        {t('Loading editor…')}
                      </p>
                    }
                  >
                    <PatientNotesEditor label="Provider notes" showLabel={false} showIcon={false} />
                  </Suspense>
                </FormikProvider>
                {actions.isError && (
                  <p role="alert" className="mt-1 text-xs text-danger">
                    {t(patientErrorMessage(actions.error))}
                  </p>
                )}
                <div className="mt-2 flex shrink-0 items-center justify-end gap-2">
                  {actions.isSuccess && !providerForm.values.notes && (
                    <p role="status" className="text-xs text-muted">
                      {t('Saved')}
                    </p>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    isPending={providerForm.isSubmitting}
                    isDisabled={
                      providerForm.isSubmitting ||
                      !providerNoteLines(providerForm.values.notes).length
                    }
                    onPress={() => void providerForm.submitForm()}
                  >
                    {providerForm.isSubmitting && (
                      <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden />
                    )}
                    {t(providerForm.isSubmitting ? 'Saving…' : 'Save note')}
                  </Button>
                </div>
              </section>
            )}
          </div>
        </Tabs.Panel>
        <Tabs.Panel id="logging" shouldForceMount className="patient-report-sidebar-view">
          <section
            aria-label={t("Doctor's Notes")}
            className="patient-report-notes"
            hidden={tab !== 'logging'}
          >
            {billingLog ? billingLog(editor) : editor}
            {summaryWarning && (
              <p role="status" className="mt-1 text-xs text-muted">
                {t(summaryWarning)}
              </p>
            )}
          </section>
        </Tabs.Panel>
      </Tabs>
    </aside>
  )
}

function NoteHistoryTime({ value }: { value: string }) {
  const timestamp = providerNoteHistoryTimestamp(value)
  return (
    <time dateTime={value} className="mt-1 block text-xs text-muted">
      {timestamp ? `${timestamp.date} ${timestamp.time}` : '—'}
    </time>
  )
}
