import { lazy, Suspense, useState, type ReactNode } from 'react'
import { Button, Tabs } from '@heroui/react'
import { ClipboardPenLine, FileText, History } from 'lucide-react'
import { translate as t, useAppTranslation } from '@/i18n'
import type { useProviderNotes } from '@/hooks/use-provider-notes'
import { providerNoteHistoryTimestamp, providerNoteLines } from '../report-notes'

const PatientNotesEditor = lazy(() =>
  import('./patient-notes-editor').then((module) => ({ default: module.PatientNotesEditor })),
)

export type DoctorNotesValues = { notes: string }

export function PatientDoctorNotes({
  history,
  billingLog,
  generatingSummary = false,
  summaryWarning,
}: {
  history: ReturnType<typeof useProviderNotes>
  billingLog?: ReactNode
  generatingSummary?: boolean
  summaryWarning?: string
}) {
  useAppTranslation()
  const [tab, setTab] = useState('logging')
  const notes = history.data ?? []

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
          <Tabs.Tab id="history">
            <History size={15} aria-hidden />
            {t('History')}
          </Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel id="history" className="patient-report-sidebar-view">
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
                    <NoteHistoryTime value={note.createdAt} />
                    <div className="col-span-full text-xs leading-relaxed text-foreground wrap-anywhere">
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
                  </li>
                ))}
              </ul>
            )}
          </section>
        </Tabs.Panel>
        <Tabs.Panel id="logging" shouldForceMount className="patient-report-sidebar-view">
          <section
            aria-label={t("Doctor's Notes")}
            className="patient-report-notes"
            hidden={tab !== 'logging'}
          >
            {billingLog}
            <Suspense
              fallback={
                <p role="status" className="text-sm text-muted">
                  {t('Loading editor…')}
                </p>
              }
            >
              <PatientNotesEditor label="Doctor's Notes" showLabel={false} showIcon={false} />
            </Suspense>
            {generatingSummary && (
              <p className="mt-1.5 text-xs" role="status">
                <span className="patient-report-summary-shimmer">{t('Generating...')}</span>
              </p>
            )}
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
    <time dateTime={value} className="truncate text-[11px] leading-tight text-muted">
      {timestamp ? `${timestamp.date} ${timestamp.time}` : '—'}
    </time>
  )
}
