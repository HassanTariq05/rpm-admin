import { Button } from '@heroui/react'
import { Activity, MonitorSmartphone, ReceiptText, UserRound } from 'lucide-react'
import { usePatientActivity } from '@/hooks/use-patient-activity'
import { translate as t } from '@/i18n'
import { providerNoteHistoryTimestamp } from '../report-notes'

const sourceIcons = new Map([
  ['billing', ReceiptText],
  ['patient', UserRound],
  ['device', MonitorSmartphone],
])

export function PatientReportActivity({
  patientId,
  organisationId,
}: {
  patientId: string
  organisationId?: string
}) {
  const query = usePatientActivity(patientId, organisationId)
  const entries = query.data?.pages.flatMap(({ activities }) => activities) ?? []

  return (
    <section aria-label={t('Patient activity')} className="patient-report-notes-history">
      {query.isLoading && (
        <p role="status" className="text-xs text-muted">
          {t('Loading patient activity…')}
        </p>
      )}
      {query.isError && !query.isFetchNextPageError && (
        <div role="alert" className="flex items-center justify-between gap-2 text-xs text-danger">
          {t('Could not load patient activity.')}
          <Button
            size="sm"
            variant="outline"
            isPending={query.isFetching}
            onPress={() => void query.refetch()}
          >
            {t('Try again')}
          </Button>
        </div>
      )}
      {query.isSuccess && !entries.length && (
        <div className="flex min-h-16 flex-1 items-center justify-center gap-2 text-xs text-muted">
          <Activity size={16} className="admin-icon-violet" aria-hidden />
          {t('No patient activity yet.')}
        </div>
      )}
      {!!entries.length && (
        <ul className="patient-report-notes-list">
          {entries.map(({ id, summary, createdAt, source, action }) => {
            const key = source.trim().toLowerCase()
            const Icon = sourceIcons.get(key) ?? Activity
            const timestamp = providerNoteHistoryTimestamp(createdAt)
            return (
              <li
                key={id}
                className="patient-report-note patient-report-activity-item"
                data-source={key}
              >
                <span className="patient-report-activity-icon" aria-hidden>
                  <Icon size={16} />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium leading-snug wrap-anywhere">
                    {summary || action}
                  </p>
                  <time dateTime={createdAt} className="mt-1 block text-xs text-muted">
                    {timestamp ? `${timestamp.date} ${timestamp.time}` : '—'}
                  </time>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {query.hasNextPage && (
        <Button
          className="mt-2 self-center"
          size="sm"
          variant="outline"
          isPending={query.isFetchingNextPage}
          onPress={() => void query.fetchNextPage()}
        >
          {t(query.isFetchNextPageError ? 'Try again' : 'Load more')}
        </Button>
      )}
    </section>
  )
}
