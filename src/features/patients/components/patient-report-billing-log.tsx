import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Button, Calendar, Checkbox, Dropdown, Input, Label, Popover } from '@heroui/react'
import { getLocalTimeZone, today, type CalendarDate } from '@internationalized/date'
import {
  Activity,
  ChevronDown,
  Clock3,
  Loader2,
  MessageCircle,
  Pause,
  Play,
  RotateCcw,
  Stethoscope,
} from 'lucide-react'
import { toast } from 'sonner'
import { billingChoices, billingError } from '@/features/billing/billing-format'
import { billingActionPermissions } from '@/features/billing/billing-permissions'
import { BillingSelect } from '@/features/billing/billing-ui'
import { useBillingMutation } from '@/hooks/use-billing'
import { patientActivityKey } from '@/hooks/use-patient-activity'
import { useUsersByRoleName } from '@/hooks/use-users'
import { organizationId } from '@/lib/administration'
import { dateFormatter, translate as t } from '@/i18n'
import {
  activities,
  categories,
  communicationTypes,
  pathways,
  type BillingCommunicationWrite,
  type BillingTimeWrite,
} from '@/services/billing-services/billing-services'
import { providerNoteLines } from '../report-notes'

const presets = [20, 30, 40, 50, 60, 80, 100, 120]
const minute = 60_000
type Timer = {
  elapsed: number
  startedAt: number | null
  rangeStart: number | null
  rangeEnd: number | null
}
const idleTimer: Timer = { elapsed: 0, startedAt: null, rangeStart: null, rangeEnd: null }

function durationValue(seconds: number, showSeconds: boolean) {
  const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60]
  if (showSeconds) parts.push(seconds % 60)
  return parts.map((part) => String(part).padStart(2, '0')).join(':')
}

function parseDuration(value: string) {
  if (!value.trim()) return 0
  const match = /^(\d{1,3}):([0-5]\d)$/.exec(value.trim())
  return match ? (Number(match[1]) * 60 + Number(match[2])) * minute : null
}

function timeOnDate(at: number, date: CalendarDate, timeZone: string) {
  const time = new Date(at)
  if (
    time.getFullYear() === date.year &&
    time.getMonth() + 1 === date.month &&
    time.getDate() === date.day
  )
    return at
  const target = date.toDate(timeZone)
  return target.setHours(
    time.getHours(),
    time.getMinutes(),
    time.getSeconds(),
    time.getMilliseconds(),
  )
}

export function PatientReportBillingLog({
  patientId,
  organisationId,
  notes,
  onLogged,
  children,
}: {
  patientId: string
  organisationId?: string
  notes: string
  onLogged: (submittedNotes: string) => void
  children: ReactNode
}) {
  const queryClient = useQueryClient()
  const [mode, setMode] = useState<'time' | 'communication'>('time')
  const [category, setCategory] = useState<BillingTimeWrite['serviceCategory']>('RPM')
  const [activity, setActivity] = useState<BillingTimeWrite['activityType']>('data_review')
  const [pathway, setPathway] = useState<NonNullable<BillingTimeWrite['pathway']> | ''>('')
  const [communicationType, setCommunicationType] =
    useState<BillingCommunicationWrite['communicationType']>('phone')
  const [interactive, setInteractive] = useState(false)
  const [outcome, setOutcome] = useState('')
  const [providerId, setProviderId] = useState('')
  const [date, setDate] = useState<CalendarDate | null>(null)
  const [dateOpen, setDateOpen] = useState(false)
  const providersQuery = useUsersByRoleName('Provider', true)
  const providers = (providersQuery.data ?? [])
    .filter((user) => !organisationId || organizationId(user) === organisationId)
    .map(({ id, name, email }) => ({ id, label: name?.trim() || email || id }))
  const selectedProviderId = providers.some(({ id }) => id === providerId) ? providerId : ''
  const [durationInput, setDurationInput] = useState<string | null>(null)
  const [editingDuration, setEditingDuration] = useState(false)
  const [timer, setTimer] = useState(idleTimer)
  const [runningSeconds, setRunningSeconds] = useState(0)
  const [error, setError] = useState<{ message: string; duration?: boolean } | null>(null)
  const submitting = useRef(false)

  const time = useBillingMutation(
    billingActionPermissions.time,
    (service, value: BillingTimeWrite) => service.createTime(value),
  )
  const communication = useBillingMutation(
    billingActionPermissions.communication,
    (service, value: BillingCommunicationWrite) => service.createCommunication(value),
  )
  const pending = time.isPending || communication.isPending
  const running = timer.startedAt !== null
  const clinical = mode === 'time'
  const timeZone = getLocalTimeZone()
  const currentDay = today(timeZone)
  const selectedDate = date ?? currentDay
  const dateLabel =
    selectedDate.compare(currentDay) === 0
      ? t('Today')
      : dateFormatter({
          month: 'short',
          day: 'numeric',
          ...(selectedDate.year !== currentDay.year && { year: 'numeric' }),
        }).format(selectedDate.toDate(timeZone))

  useEffect(() => {
    const { elapsed, startedAt } = timer
    if (startedAt === null) return
    const interval = window.setInterval(() => {
      setRunningSeconds(Math.floor((elapsed + Math.max(0, Date.now() - startedAt)) / 1000))
    }, 1000)
    return () => window.clearInterval(interval)
  }, [timer])

  function readTimer(at: number) {
    if (durationInput !== null) return parseDuration(durationInput)
    return timer.elapsed + (timer.startedAt === null ? 0 : Math.max(0, at - timer.startedAt))
  }

  function setDuration(milliseconds: number) {
    setTimer({ ...idleTimer, elapsed: milliseconds })
    setDurationInput(null)
    setError(null)
  }

  function toggleTimer() {
    const at = Date.now()
    const milliseconds = readTimer(at)
    if (milliseconds === null) {
      setError({ message: 'Enter a duration in hours and minutes, such as 00:20.', duration: true })
      return
    }
    setDurationInput(null)
    setError(null)
    setRunningSeconds(Math.floor(milliseconds / 1000))
    setTimer({
      elapsed: milliseconds,
      startedAt: running ? null : at,
      rangeStart: (durationInput === null ? timer.rangeStart : null) ?? at - milliseconds,
      rangeEnd: running ? at : null,
    })
  }

  async function log() {
    if (submitting.current) return
    const at = Date.now()
    const milliseconds = readTimer(at)
    if (milliseconds === null) {
      setError({ message: 'Enter a duration in hours and minutes, such as 00:20.', duration: true })
      return
    }
    const durationMinutes = Math.floor(milliseconds / minute)
    if (clinical && durationMinutes < 1) {
      setError({ message: 'Clinical time must be at least one minute.', duration: true })
      return
    }
    if (clinical && category === 'CCM' && !pathway) {
      setError({ message: 'Choose a pathway.' })
      return
    }

    const documentation = providerNoteLines(notes)
      .map(({ spans }) => spans.map(({ text }) => text).join(''))
      .join('\n')
      .trim()
    const owner = {
      patientId,
      organisationId,
      documentation: documentation || undefined,
      ...(selectedProviderId ? { providerId: selectedProviderId } : {}),
    }
    const rangeStart = durationInput === null ? timer.rangeStart : null
    const rangeEnd = durationInput === null ? timer.rangeEnd : null
    const end = rangeEnd ?? at
    const logDate = date ?? today(timeZone)
    const dayStart = logDate.toDate(timeZone).getTime()
    const dayEnd = logDate.add({ days: 1 }).toDate(timeZone).getTime() - 1
    const wallDuration = rangeStart === null ? milliseconds : end - rangeStart
    const span = wallDuration > dayEnd - dayStart ? milliseconds : wallDuration
    if (clinical && span > dayEnd - dayStart) {
      setError({ message: 'The duration must fit within the selected date.', duration: true })
      return
    }
    const logEnd = Math.min(dayEnd, Math.max(dayStart + span, timeOnDate(end, logDate, timeZone)))
    setTimer({
      elapsed: milliseconds,
      startedAt: null,
      rangeStart,
      rangeEnd: rangeStart === null ? null : end,
    })
    setDurationInput(null)
    setError(null)
    submitting.current = true
    try {
      if (clinical) {
        await time.mutateAsync({
          ...owner,
          serviceCategory: category,
          activityType: activity,
          pathway: category === 'CCM' && pathway ? pathway : undefined,
          startTime: new Date(logEnd - span).toISOString(),
          endTime: new Date(logEnd).toISOString(),
          durationMinutes,
        })
      } else {
        await communication.mutateAsync({
          ...owner,
          communicationType,
          communicationDatetime: new Date(
            Math.min(dayEnd, Math.max(dayStart, timeOnDate(rangeStart ?? at, logDate, timeZone))),
          ).toISOString(),
          isInteractive: interactive,
          durationMinutes: durationMinutes || undefined,
          outcome: outcome.trim() || undefined,
        })
        setInteractive(false)
        setOutcome('')
      }
      setDuration(0)
      onLogged(notes)
      void queryClient.invalidateQueries({ queryKey: patientActivityKey(patientId) })
      toast.success(t(clinical ? 'Time entry submitted for review.' : 'Communication recorded.'))
    } catch (failure) {
      setError({ message: billingError(failure) })
    } finally {
      submitting.current = false
    }
  }

  const timerAction = running
    ? t('Pause timer')
    : timer.elapsed
      ? t('Resume timer')
      : t('Start timer')
  return (
    <>
      <section aria-label={t('Log activity')} className="patient-report-billing-log">
        <div className="patient-report-log-modes" role="group" aria-label={t('Log activity')}>
          <Button
            type="button"
            size="sm"
            variant={clinical ? 'secondary' : 'ghost'}
            aria-pressed={clinical}
            isDisabled={pending}
            onPress={() => {
              setMode('time')
              setError(null)
            }}
          >
            <Clock3 size={14} aria-hidden />
            {t('Clinical time')}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={clinical ? 'ghost' : 'secondary'}
            aria-pressed={!clinical}
            isDisabled={pending}
            onPress={() => {
              setMode('communication')
              setError(null)
            }}
          >
            <MessageCircle size={14} aria-hidden />
            {t('Communication')}
          </Button>
        </div>
        <div className="patient-report-log-fields" data-mode={mode}>
          {clinical ? (
            <>
              <BillingSelect
                label="Service"
                value={category}
                options={billingChoices(categories)}
                isDisabled={pending}
                onChange={(next) => setCategory(next as BillingTimeWrite['serviceCategory'])}
              />
              <BillingSelect
                label="Activity"
                value={activity}
                options={billingChoices(activities)}
                icon={<Activity size={15} />}
                isDisabled={pending}
                onChange={(next) => setActivity(next as BillingTimeWrite['activityType'])}
              />
              {category === 'CCM' && (
                <div className="patient-report-log-field-wide">
                  <BillingSelect
                    label="Care pathway"
                    value={pathway}
                    required
                    options={billingChoices(pathways)}
                    placeholder="Choose a pathway"
                    isDisabled={pending}
                    onChange={(next) => {
                      setPathway(next as typeof pathway)
                      if (!error?.duration) setError(null)
                    }}
                  />
                </div>
              )}
            </>
          ) : (
            <>
              <BillingSelect
                label="Communication type"
                value={communicationType}
                options={billingChoices(communicationTypes)}
                icon={<MessageCircle size={15} />}
                isDisabled={pending}
                onChange={(next) =>
                  setCommunicationType(next as BillingCommunicationWrite['communicationType'])
                }
              />
              <label className="grid min-w-0 gap-1 text-xs font-semibold">
                <span>{t('Outcome (optional)')}</span>
                <Input
                  value={outcome}
                  placeholder={t('Describe the outcome')}
                  disabled={pending}
                  onChange={(event) => setOutcome(event.currentTarget.value)}
                />
              </label>
              <Checkbox
                className="patient-report-log-field-wide"
                isSelected={interactive}
                onChange={setInteractive}
                isDisabled={pending}
              >
                <Checkbox.Content className="flex flex-row items-center">
                  <Checkbox.Control>
                    <Checkbox.Indicator />
                  </Checkbox.Control>
                  <Label className="text-xs">{t('Interactive communication')}</Label>
                </Checkbox.Content>
              </Checkbox>
            </>
          )}
        </div>
        {error && (
          <p role="alert" className="text-xs text-danger">
            {t(error.message)}
          </p>
        )}
        <div className="patient-report-log-action">
          <div className="patient-report-log-provider">
            <BillingSelect
              label="Provider"
              placeholder={
                providersQuery.isLoading
                  ? 'Loading providers…'
                  : providers.length
                    ? 'Select a provider'
                    : 'No providers available'
              }
              value={selectedProviderId}
              options={
                selectedProviderId ? [{ id: '', label: t('No provider') }, ...providers] : providers
              }
              icon={<Stethoscope size={15} />}
              hideLabel
              isDisabled={pending || !providers.length || providersQuery.isError}
              onChange={setProviderId}
            />
          </div>
          <div className="patient-report-log-timer">
            <div className="patient-report-log-duration">
              <Input
                aria-label={t('Duration (hh:mm)')}
                aria-invalid={error?.duration}
                value={
                  durationInput ??
                  durationValue(
                    running ? runningSeconds : Math.floor(timer.elapsed / 1000),
                    running || (timer.rangeStart !== null && !editingDuration),
                  )
                }
                placeholder={t('hh:mm')}
                maxLength={6}
                className="text-center tabular-nums"
                autoComplete="off"
                readOnly={running}
                disabled={pending}
                onFocus={(event) => {
                  setEditingDuration(true)
                  event.currentTarget.select()
                }}
                onBlur={() => setEditingDuration(false)}
                onChange={(event) => {
                  setDurationInput(event.currentTarget.value)
                  setError(null)
                }}
              />
              <Dropdown>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  isIconOnly
                  aria-label={t('Duration presets')}
                  isDisabled={running || pending}
                >
                  <ChevronDown size={15} aria-hidden />
                </Button>
                <Dropdown.Popover placement="bottom end">
                  <Dropdown.Menu aria-label={t('Duration presets')}>
                    {presets.map((minutes) => (
                      <Dropdown.Item
                        key={minutes}
                        id={minutes}
                        onAction={() => setDuration(minutes * minute)}
                      >
                        {t('{{count}} min', { count: minutes })}
                      </Dropdown.Item>
                    ))}
                  </Dropdown.Menu>
                </Dropdown.Popover>
              </Dropdown>
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              isIconOnly
              aria-label={timerAction}
              isDisabled={pending}
              onPress={toggleTimer}
            >
              {running ? <Pause size={14} aria-hidden /> : <Play size={14} aria-hidden />}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              isIconOnly
              aria-label={t('Reset timer')}
              isDisabled={pending}
              onPress={() => setDuration(0)}
            >
              <RotateCcw size={14} aria-hidden />
            </Button>
          </div>
          <div className="patient-report-log-date">
            <Popover isOpen={dateOpen} onOpenChange={setDateOpen}>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="patient-report-log-date-trigger"
                isDisabled={pending}
              >
                {dateLabel}
              </Button>
              <Popover.Content placement="bottom" className="billing-calendar-popover">
                <Popover.Dialog aria-label={t('Logging date')}>
                  <Calendar
                    aria-label={t('Logging date')}
                    value={selectedDate}
                    onChange={(next) => {
                      setDate(next.compare(currentDay) === 0 ? null : next)
                      setDateOpen(false)
                      setError(null)
                    }}
                  >
                    <Calendar.Header>
                      <Calendar.NavButton slot="previous" />
                      <Calendar.Heading />
                      <Calendar.NavButton slot="next" />
                    </Calendar.Header>
                    <Calendar.Grid>
                      <Calendar.GridHeader>
                        {(day) => <Calendar.HeaderCell>{day}</Calendar.HeaderCell>}
                      </Calendar.GridHeader>
                      <Calendar.GridBody>{(day) => <Calendar.Cell date={day} />}</Calendar.GridBody>
                    </Calendar.Grid>
                  </Calendar>
                </Popover.Dialog>
              </Popover.Content>
            </Popover>
          </div>
        </div>
        {providersQuery.isError && (
          <div role="alert" className="flex items-center justify-between gap-2 text-xs text-danger">
            {t('Unable to load providers.')}
            <Button
              size="sm"
              variant="ghost"
              isPending={providersQuery.isFetching}
              onPress={() => void providersQuery.refetch()}
            >
              {t('Try again')}
            </Button>
          </div>
        )}
      </section>
      {children}
      <div className="mt-2 flex shrink-0 justify-end">
        <Button
          type="button"
          size="sm"
          variant="primary"
          isPending={pending}
          onPress={() => void log()}
        >
          {pending && <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden />}
          {t(clinical ? 'Log clinical time' : 'Record communication')}
        </Button>
      </div>
    </>
  )
}
