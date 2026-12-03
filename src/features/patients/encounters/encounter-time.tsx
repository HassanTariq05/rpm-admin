import { useEffect, useId, useState } from 'react'
import { Button, Input, Label, TextField } from '@heroui/react'
import { skipToken, useQuery } from '@tanstack/react-query'
import { ChevronDown, Clock3, Play, RotateCcw, Square } from 'lucide-react'
import { useAuthStore } from '@/stores/auth-store'
import { translate as t } from '@/i18n'
import type { PatientRecord } from '@/services/patient-services/patient-services'
import type { RpmNoteDetail } from '@/services/reading-services/rpm-note-service'
import { elapsedTime, encounterDate } from './encounter-document'
import { useEncounters } from './use-encounters'

function duration(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
}

type DraftTimer = { startedAt: number | null; seconds: number }
const emptyTimer: DraftTimer = { startedAt: null, seconds: 0 }

function restoreTimer(key: string): DraftTimer {
  try {
    const timer = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (
      timer &&
      (timer.startedAt === null || duration(timer.startedAt) !== undefined) &&
      duration(timer.seconds) !== undefined
    )
      return timer
  } catch {
    // In-memory timing still works when browser storage is unavailable.
  }
  return emptyTimer
}

export function EncounterTime({
  patient,
  note,
  locked,
  pending,
  onAddTime,
}: {
  patient: PatientRecord
  note: RpmNoteDetail
  locked: boolean
  pending: boolean
  onAddTime: (seconds: number, source: 'timer' | 'manual') => void
}) {
  const { key, service, allowed } = useEncounters(patient)
  const summary = useQuery({
    queryKey: [...key, note.id, 'time-summary'],
    queryFn: allowed ? ({ signal }) => service.timeSummary(note.id, signal) : skipToken,
    retry: false,
  })
  const entries = note.timeEntries ?? []
  const active =
    note.status === 'SIGNED'
      ? undefined
      : entries.find((entry) => {
          if (entry.stoppedAt || entry.endedAt || entry.endTime) return false
          const status = typeof entry.status === 'string' ? entry.status.toUpperCase() : ''
          return (
            ['ACTIVE', 'RUNNING', 'PAUSED'].includes(status) ||
            (!status && !!(entry.startedAt ?? entry.startTime))
          )
        })
  const paused = typeof active?.status === 'string' && active.status.toUpperCase() === 'PAUSED'
  const start = active?.resumedAt ?? active?.startedAt ?? active?.startTime
  const startedAt = typeof start === 'string' ? Date.parse(start) : NaN
  const userId = useAuthStore((state) => state.auth.user?.id)
  const storageKey = `rpm-encounter-stopwatch:${userId}:${note.id}`
  const [timer, setTimer] = useState(() => restoreTimer(storageKey))
  const [manual, setManual] = useState('')
  const [compact, setCompact] = useState(false)
  const controlsId = useId()
  const [now, setNow] = useState(Date.now)
  const tracking = !locked && !active && timer.startedAt != null
  const draftSeconds =
    tracking && timer.startedAt != null
      ? Math.max(0, Math.floor((now - timer.startedAt) / 1000))
      : timer.seconds
  const manualMinutes = Number(manual)
  const validMinutes =
    Number.isSafeInteger(manualMinutes) &&
    manualMinutes > 0 &&
    Number.isSafeInteger(manualMinutes * 60)
  const canEnter = !locked && !active && !tracking && !pending

  function updateTimer(next: DraftTimer) {
    setTimer(next)
    try {
      if (next.startedAt == null && !next.seconds) sessionStorage.removeItem(storageKey)
      else sessionStorage.setItem(storageKey, JSON.stringify(next))
    } catch {
      // In-memory timing still works when browser storage is unavailable.
    }
  }
  useEffect(() => {
    if (!tracking && (!active || paused || !Number.isFinite(startedAt))) return
    const interval = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [active, paused, startedAt, tracking])
  const recorded =
    duration(summary.data?.totalDurationSeconds) ??
    duration(note.timeSummary?.totalDurationSeconds) ??
    note.totalDurationSeconds
  const timerElapsed = duration(active?.durationSeconds) ?? 0
  const runningSeconds =
    active && !paused && Number.isFinite(startedAt) ? Math.max(0, (now - startedAt) / 1000) : 0
  const displayedTime = active
    ? elapsedTime(timerElapsed + runningSeconds)
    : locked
      ? recorded == null
        ? '—'
        : elapsedTime(recorded)
      : elapsedTime(draftSeconds)
  const controlsLabel = t(compact ? 'Show timer details' : 'Hide timer details')
  return (
    <section className="encounter-card encounter-time-card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Clock3 size={21} className="admin-icon-blue" />
          <div>
            <h2 className="font-semibold">{t('Encounter time')}</h2>
            <p className="text-xs text-muted">
              {t(active && paused ? 'Paused' : active || tracking ? 'Running' : 'Stopped')}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="text-lg font-semibold tabular-nums" aria-label={t('Stopwatch time')}>
            {displayedTime}
          </span>
          <Button
            isIconOnly
            size="sm"
            variant="ghost"
            className="encounter-timer-toggle"
            aria-label={controlsLabel}
            aria-controls={controlsId}
            aria-expanded={!compact}
            onPress={() => setCompact(!compact)}
          >
            <ChevronDown size={16} aria-hidden="true" className={compact ? '' : 'rotate-180'} />
          </Button>
        </div>
      </div>
      <div id={controlsId} className="encounter-timer-details space-y-3" data-compact={compact}>
        {!locked && !active && (
          <div>
            <div className="flex flex-wrap gap-2">
              {tracking ? (
                <Button
                  size="sm"
                  variant="outline"
                  isDisabled={pending}
                  onPress={() => {
                    const seconds = Math.max(
                      0,
                      Math.floor((Date.now() - (timer.startedAt ?? Date.now())) / 1000),
                    )
                    updateTimer({ startedAt: null, seconds })
                  }}
                >
                  <Square size={14} />
                  {t('Stop timer')}
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  isDisabled={pending || draftSeconds > 0}
                  onPress={() => {
                    const startedAt = Date.now()
                    setNow(startedAt)
                    updateTimer({ startedAt, seconds: 0 })
                  }}
                >
                  <Play size={14} />
                  {t('Start timer')}
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                isDisabled={pending || (!tracking && !draftSeconds)}
                onPress={() => updateTimer(emptyTimer)}
              >
                <RotateCcw size={14} />
                {t('Reset timer')}
              </Button>
              {!tracking && draftSeconds > 0 && (
                <Button
                  size="sm"
                  variant="primary"
                  isDisabled={pending}
                  onPress={() => {
                    onAddTime(draftSeconds, 'timer')
                    updateTimer(emptyTimer)
                  }}
                >
                  {t('Add timer to Plan')}
                </Button>
              )}
            </div>
          </div>
        )}
        {!locked && (
          <div className="space-y-1 border-t border-border pt-2">
            <div className="flex flex-wrap items-end gap-2">
              <TextField
                className="w-28"
                value={manual}
                onChange={setManual}
                isDisabled={!canEnter}
                isInvalid={!!manual && !validMinutes}
              >
                <Label className="text-xs font-semibold">{t('Manual minutes')}</Label>
                <Input inputMode="numeric" type="number" min={1} step={1} placeholder="20" />
              </TextField>
              <Button
                size="sm"
                variant="outline"
                isDisabled={!canEnter || !validMinutes}
                onPress={() => {
                  onAddTime(manualMinutes * 60, 'manual')
                  setManual('')
                }}
              >
                {t('Add to Plan')}
              </Button>
            </div>
            {!!manual && !validMinutes && (
              <p className="text-xs text-danger">
                {t('Enter a positive whole number of minutes.')}
              </p>
            )}
            <p className="text-xs text-muted">
              {t('Save the Plan section to keep added time in the note.')}
            </p>
          </div>
        )}
        <p className="text-sm text-muted">
          {t('EMR-recorded duration')} · {recorded == null ? '—' : elapsedTime(recorded)}
        </p>
        {summary.isError && (
          <Button size="sm" variant="ghost" onPress={() => void summary.refetch()}>
            {t('Retry time summary')}
          </Button>
        )}
        {!!entries.length && (
          <ul className="max-h-32 space-y-1 overflow-auto border-t border-border pt-2 text-sm">
            {entries.map((entry, index) => {
              const seconds = duration(entry.durationSeconds)
              const kind = String(entry.entryType ?? entry.source ?? '').toUpperCase()
              return (
                <li key={String(entry.id ?? index)}>
                  {t(
                    kind === 'MANUAL'
                      ? 'Manual entry'
                      : kind === 'TIMER'
                        ? 'Timer entry'
                        : 'Time entry',
                  )}{' '}
                  · {encounterDate(entry.startedAt ?? entry.startTime)}
                  {seconds != null && ` · ${elapsedTime(seconds)}`}
                </li>
              )
            })}
          </ul>
        )}
        {active && (
          <p className="text-xs text-muted">
            {t('This timer was started on the server. Signing the note closes it.')}
          </p>
        )}
      </div>
    </section>
  )
}
