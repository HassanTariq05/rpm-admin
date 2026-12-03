import { useMemo, useState } from 'react'
import { Button, Checkbox } from '@heroui/react'
import { getLocalTimeZone, parseDate, today } from '@internationalized/date'
import { Activity, Link2, Sparkles } from 'lucide-react'
import { ChoiceField } from '@/app/components/administration/admin-ui'
import { readingLabel } from '@/features/device-readings/readings'
import { BloodPressureChart } from '@/features/reports/components/blood-pressure-chart'
import { GlucoseChart } from '@/features/reports/components/glucose-chart'
import { PulseOximetryChart } from '@/features/reports/components/pulse-oximetry-chart'
import { parsePressure } from '@/features/reports/pressure-readings'
import { parseGlucose } from '@/features/reports/glucose-readings'
import { parseOximetry } from '@/features/reports/oximetry-readings'
import { useReadingsByPatient } from '@/hooks/useReadings'
import { translate as t, useAppTranslation } from '@/i18n'
import {
  deviceReadingSchema,
  type DeviceReading,
} from '@/services/reading-services/reading-services'
import type { RpmNoteDetail } from '@/services/reading-services/rpm-note-service'
import { useAuthStore } from '@/stores/auth-store'
import { canReadInteractiveReport } from '../patient-permissions'
import type { PatientReadingGroup } from '../patient-rpm-pdf'
import { prepareReportAiReadings } from '../report-ai-readings'
import { useReportAiSummary } from '../use-report-ai-summary'
import { encounterDate } from './encounter-document'
import { EncounterDateField } from './encounter-fields'

import { ReadingSummaryDraft } from './encounter-ai-summary'

import { attachedReadingData, readingId, readingLine } from './encounter-attached-readings'

export function AttachedReadings({
  rows,
  details,
}: {
  rows?: RpmNoteDetail['readings']
  details?: Map<number | undefined, DeviceReading>
}) {
  return (
    <ul className="space-y-1 text-sm">
      {(rows ?? []).map((row, index) => {
        const id = readingId(row)
        const data = attachedReadingData(row)
        const reading =
          (id == null ? undefined : details?.get(id)) ?? deviceReadingSchema.safeParse(data).data
        return (
          <li key={id ?? index}>
            {reading
              ? readingLine(reading)
              : [
                  id == null ? t('Attached reading') : t('Reading #{{value0}}', { value0: id }),
                  typeof data.readingType === 'string' ? t(readingLabel(data.readingType)) : '',
                  typeof data.recordedAt === 'string' ? encounterDate(data.recordedAt) : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
          </li>
        )
      })}
    </ul>
  )
}

export function EncounterObjective({
  note,
  locked,
  pending,
  onAttach,
  onAcceptSummary,
}: {
  note: RpmNoteDetail
  locked: boolean
  pending: boolean
  onAttach: (ids: number[]) => Promise<boolean>
  onAcceptSummary: (summary: string) => void
}) {
  const { i18n } = useAppTranslation()
  const canRead = useAuthStore((state) => canReadInteractiveReport(state.auth.user))
  const token = useAuthStore((state) => state.auth.accessToken)
  const [from, setFrom] = useState(() =>
    today(getLocalTimeZone()).subtract({ days: 29 }).toString(),
  )
  const [to, setTo] = useState(() => today(getLocalTimeZone()).toString())
  const [type, setType] = useState('all')
  const [selected, setSelected] = useState<number[]>([])
  const [visible, setVisible] = useState(15)
  const [summaryRequest, setSummaryRequest] = useState(0)
  const [trend, setTrend] = useState(false)
  const validRange = !!from && !!to && from <= to
  const query = useReadingsByPatient({
    patientId: canRead && validRange ? note.patientId : undefined,
    from,
    to,
  })
  const readings = query.data ?? []
  const types = [...new Set(readings.map((reading) => reading.readingType))]
  const filtered = readings.filter((reading) => type === 'all' || reading.readingType === type)
  const attached = new Set((note.readings ?? []).map(readingId))
  const selectedIds = selected.filter(
    (id) => !attached.has(id) && filtered.some((reading) => readingId(reading) === id),
  )
  const language = i18n.resolvedLanguage === 'es' ? 'es' : 'en'
  const chosen = useMemo(() => {
    const ids = new Set(selected)
    const saved = new Set(note.readings?.map(readingId))
    return (query.data ?? []).filter((reading) => {
      const id = readingId(reading)
      return (
        (type === 'all' || reading.readingType === type) &&
        (!ids.size || (id != null && ids.has(id) && !saved.has(id)))
      )
    })
  }, [query.data, type, selected, note.readings])
  const prepared = useMemo(() => {
    if (!summaryRequest || !validRange || !chosen.length) return null
    const groups = new Map<string, PatientReadingGroup>()
    for (const reading of chosen) {
      const group = groups.get(reading.readingType) ?? { type: reading.readingType, readings: [] }
      group.readings.push(reading)
      groups.set(group.type, group)
    }
    const days =
      (parseDate(to).toDate('UTC').getTime() - parseDate(from).toDate('UTC').getTime()) /
        86_400_000 +
      1
    return prepareReportAiReadings([...groups.values()], language, days)
  }, [summaryRequest, validRange, chosen, language, from, to])
  const ai = useReportAiSummary(
    prepared?.input,
    String(summaryRequest),
    canRead && !locked ? token : undefined,
  )
  const summary = ai.output && prepared?.display(ai.output)
  const reset = () => {
    setSelected([])
    setVisible(15)
    setSummaryRequest(0)
    setTrend(false)
  }

  const supportsTrend = ['blood_pressure', 'blood_glucose', 'pulse_ox'].includes(type)

  return (
    <div className="space-y-3">
      {!!note.readings?.length && (
        <div className="space-y-2 rounded-lg border border-border p-3">
          <h4 className="text-sm font-semibold">
            {t('Attached readings')} · {note.readings.length}
          </h4>
          <AttachedReadings
            rows={note.readings}
            details={new Map(readings.map((reading) => [readingId(reading), reading]))}
          />
        </div>
      )}
      {canRead && (
        <>
          <div className="grid items-end gap-2 sm:grid-cols-3">
            <EncounterDateField
              label="Readings from"
              value={from}
              onChange={(value) => {
                reset()
                setType('all')
                setFrom(value)
              }}
            />
            <EncounterDateField
              label="Readings through"
              value={to}
              onChange={(value) => {
                reset()
                setType('all')
                setTo(value)
              }}
            />
            <ChoiceField
              label="Reading type"
              value={type}
              onChange={(value) => {
                reset()
                setType(value)
              }}
              options={[
                { id: 'all', label: 'All readings' },
                ...types.map((id) => ({ id, label: readingLabel(id) })),
              ]}
            />
          </div>
          {!validRange ? (
            <p role="alert" className="text-sm text-danger">
              {t('Choose a valid reading date range.')}
            </p>
          ) : query.isPending ? (
            <p role="status" className="text-sm text-muted">
              {t('Loading readings…')}
            </p>
          ) : query.isError ? (
            <Button variant="outline" size="sm" onPress={() => void query.refetch()}>
              {t('Retry readings')}
            </Button>
          ) : !filtered.length ? (
            <p className="text-sm text-muted">{t('No readings in this date range.')}</p>
          ) : (
            <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border">
              {filtered.slice(0, visible).map((reading) => {
                const id = readingId(reading)
                return (
                  <li key={reading.id} className="text-sm">
                    {!locked && id != null ? (
                      <Checkbox
                        className="w-full"
                        isSelected={selectedIds.includes(id) || attached.has(id)}
                        isDisabled={pending || attached.has(id)}
                        onChange={(checked) => {
                          setSummaryRequest(0)
                          setSelected((current) =>
                            checked ? [...current, id] : current.filter((item) => item !== id),
                          )
                        }}
                      >
                        <Checkbox.Content className="w-full min-w-0 items-center gap-2 px-3 py-2 font-normal hover:bg-surface-muted">
                          <Checkbox.Control>
                            <Checkbox.Indicator />
                          </Checkbox.Control>
                          <span className="min-w-0 flex-1 wrap-anywhere">
                            {readingLine(reading)}
                          </span>
                          {attached.has(id) && (
                            <span className="shrink-0 text-xs text-muted">{t('Attached')}</span>
                          )}
                        </Checkbox.Content>
                      </Checkbox>
                    ) : (
                      <div className="flex items-center gap-2 px-3 py-2">
                        <Activity size={15} className="shrink-0 text-accent" aria-hidden="true" />
                        <span className="min-w-0 wrap-anywhere">{readingLine(reading)}</span>
                      </div>
                    )}
                  </li>
                )
              })}
              {visible < filtered.length && (
                <li className="p-2">
                  <Button size="sm" variant="ghost" onPress={() => setVisible(visible + 15)}>
                    {t('Show more readings')}
                  </Button>
                </li>
              )}
            </ul>
          )}
          {supportsTrend && !!filtered.length && (
            <>
              <Button
                variant="outline"
                size="sm"
                aria-expanded={trend}
                onPress={() => setTrend(!trend)}
              >
                {t(trend ? 'Hide trend' : 'Show trend')}
              </Button>
              {trend && (
                <div className="min-w-0 overflow-auto">
                  {type === 'blood_pressure' && (
                    <BloodPressureChart
                      readings={parsePressure(filtered)}
                      device={t('Patient readings')}
                    />
                  )}
                  {type === 'blood_glucose' && (
                    <GlucoseChart
                      readings={parseGlucose(filtered)}
                      device={t('Patient readings')}
                    />
                  )}
                  {type === 'pulse_ox' && (
                    <PulseOximetryChart
                      readings={parseOximetry(filtered)}
                      device={t('Patient readings')}
                    />
                  )}
                </div>
              )}
            </>
          )}
          {!locked && (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                isDisabled={!selectedIds.length || pending}
                onPress={() => {
                  void onAttach(selectedIds).then((saved) => {
                    if (saved) reset()
                  })
                }}
              >
                <Link2 size={15} />
                {t('Attach readings')}
                {selectedIds.length ? ` (${selectedIds.length})` : ''}
              </Button>
              <Button
                size="sm"
                variant="outline"
                isDisabled={!filtered.length || pending}
                isPending={ai.status === 'loading'}
                onPress={() => setSummaryRequest((current) => current + 1)}
              >
                <Sparkles size={15} />
                {t('Summarize readings with AI')}
              </Button>
            </div>
          )}
          {!!summaryRequest && !prepared && (
            <p className="text-sm text-muted">
              {t('There are no supported measurements to summarize.')}
            </p>
          )}
          {ai.status === 'loading' && (
            <p role="status" className="text-sm text-muted">
              {t('Generating summary…')}
            </p>
          )}
          {ai.status !== 'idle' && ai.status !== 'loading' && ai.status !== 'ready' && (
            <p role="alert" className="text-sm text-danger">
              {t(
                'The AI readings summary is unavailable. You can retry or write the note manually.',
              )}
            </p>
          )}
          {summary && (
            <ReadingSummaryDraft
              summary={summary}
              label="Use in Objective"
              onAccept={onAcceptSummary}
              onDismiss={() => setSummaryRequest(0)}
            />
          )}
        </>
      )}
    </div>
  )
}
