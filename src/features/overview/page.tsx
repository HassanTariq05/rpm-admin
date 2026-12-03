'use client'

import {
  Avatar,
  Card,
  Chip,
  EmptyState,
  ProgressBar,
  Separator,
  ToggleButton,
  ToggleButtonGroup,
  DateField,
  DateRangePicker,
  RangeCalendar,
} from '@heroui/react'
import { getLocalTimeZone, toCalendarDate, today, type DateValue } from '@internationalized/date'
import { useState, type CSSProperties, type ReactNode } from 'react'

import { ChartLegend, ComplianceChart, ServiceBarChart, Sparkline } from './charts'

import { useOverview } from './overview-context'

import {
  matchesQuery,
  matchesStatus,
  periodLabel,
  periods,
  statusColor,
  statusFilters,
  type Period,
  type StatusFilter,
} from './data'

import { HeartIcon, MedicalIcon, UsersIcon } from './icons'
import { useOverviewDashboard } from '@/hooks/use-overview'
import { useAdminScope } from '@/hooks/use-administration'
import { OrganizationChoice } from './organization-choice'
import { Building2 } from 'lucide-react'
import { useOrganizations } from '@/hooks/use-organizations'
import { dateFormatter, numberFormatter, translate as t, useAppTranslation } from '@/i18n'
import { OverviewLoading } from './overview-loading'

const panelStyle: CSSProperties = {
  borderRadius: 16,
  boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)',
}

const sparkColor = {
  accent: 'var(--accent)',
  danger: 'var(--danger)',
  foreground: 'var(--foreground)',
}

function getPeriodDateRange(period: Period) {
  const end = today(getLocalTimeZone())
  const start =
    period === '12m'
      ? end.subtract({ months: 12 }).add({ days: 1 })
      : end.subtract({ days: period === '90d' ? 89 : 29 })
  return { start, end }
}

function SectionHeading({ description, title }: { description: string; title: string }) {
  return (
    <div className="mb-3">
      <h2 className="text-base font-semibold tracking-tight">{t(title)}</h2>
      <p className="text-sm text-muted">{t(description)}</p>
    </div>
  )
}

function MetricIcon({ children }: { children: ReactNode }) {
  return (
    <span className="flex size-7 items-center justify-center rounded-lg bg-default text-muted">
      {children}
    </span>
  )
}

function StatusChip({
  children,
  color,
}: {
  children: string
  color: 'accent' | 'danger' | 'default' | 'success' | 'warning'
}) {
  return (
    <Chip color={color} size="sm" variant="soft">
      <Chip.Label>{t(children)}</Chip.Label>
    </Chip>
  )
}

const flatTrend = Array<number>(8).fill(0)
const serviceLabels = ['RPM setup', 'Education', 'Monitoring', 'Care mgmt', 'CCM']
const rangeLabel = dateFormatter({ month: 'short', day: 'numeric', timeZone: 'UTC' })

function reviewDates(range: DateValueRange, period: Period) {
  const start = toCalendarDate(range.start)
  const end = toCalendarDate(range.end)
  const days =
    start.compare(end) < 0 ? start.calendar.toJulianDay(end) - start.calendar.toJulianDay(start) : 0
  const points = Math.min(days + 1, period === '90d' ? 3 : period === '12m' ? 4 : 5)
  return Array.from({ length: points }, (_, index) => {
    const day = points === 1 ? 0 : Math.round((index * days) / (points - 1))
    return rangeLabel.format(start.add({ days: day }).toDate('UTC'))
  })
}

type DateValueRange = {
  start: DateValue
  end: DateValue
}

const readingDate = dateFormatter({ month: 'short', day: 'numeric', year: 'numeric' })
const overviewNumber = numberFormatter()
const approximate = (value?: boolean) => (value ? ` · ${t('Approximate')}` : '')

function formatReadingDate(value?: string | null) {
  if (!value) return t('No recent reading')
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? t('Unknown date') : readingDate.format(date)
}

export function OverviewPage() {
  useAppTranslation()
  const { query, setStatusFilter, statusFilter } = useOverview()

  const [period, setPeriod] = useState<Period>('30d')
  const [isCustomDateRange, setIsCustomDateRange] = useState(false)

  const [dateRange, setDateRange] = useState<DateValueRange>(() => getPeriodDateRange('30d'))

  const [selectedOrganizationId, setSelectedOrganizationId] = useState('')

  const scope = useAdminScope()
  const organizations = useOrganizations(scope.isSuperAdmin)

  const organizationId = scope.isSuperAdmin
    ? selectedOrganizationId || organizations.data?.[0]?.id || null
    : scope.orgId || null

  const handlePeriodChange = (nextPeriod: Period) => {
    setPeriod(nextPeriod)
    setIsCustomDateRange(false)
    setDateRange(getPeriodDateRange(nextPeriod))
  }

  const handleDateRangeChange = (range: DateValueRange | null) => {
    if (!range) return

    setDateRange(range)
    setIsCustomDateRange(true)
  }

  const from = dateRange.start.toString()
  const to = dateRange.end.toString()

  const { data: dashboard, isLoading, isError } = useOverviewDashboard(organizationId, from, to)
  const isOrganizationLoading = scope.isSuperAdmin && organizations.isLoading
  const hasNoOrganizations = scope.isSuperAdmin && organizations.data?.length === 0
  const isDashboardLoading = isOrganizationLoading || isLoading

  const kpis = dashboard?.kpis
  const capture = kpis?.readingsCapturePct
  const alerts = kpis?.criticalAlerts
  const adherence = kpis?.carePlanAdherence
  const risk = kpis?.patientsAtRisk
  const overdue = kpis?.overdueFollowUps
  const onPlan = adherence?.available ? adherence.onPlan : undefined
  const patientsOnPlanTotal = adherence?.available ? adherence.total : undefined
  const adherencePct = adherence?.available ? (adherence.pct ?? 0) : 0
  const overdueCount = overdue?.available ? (overdue.openOverdue ?? 0) : 0
  const totalOpen = overdue?.available ? overdue.totalOpen : undefined

  const number = (value: number | null | undefined) => overviewNumber.format(value ?? 0)
  const percent = (value: number | null | undefined) => `${number(value)}%`

  const rpm = [
    {
      label: 'Active RPM patients',
      value: number(kpis?.activeRpmPatients?.count),
      detail: t('{{count}} enrolled this month', { count: kpis?.enrolledThisMonth?.count ?? 0 }),
      tone: 'foreground',
      Icon: UsersIcon,
    },
    {
      label: 'Readings captured',
      value: percent(capture?.pct),
      detail:
        t('{{actual}} of {{expected}} expected reading-days', {
          actual: number(capture?.actualDays),
          expected: number(capture?.expectedDays),
        }) + approximate(capture?.approximate),
      tone: 'accent',
      Icon: HeartIcon,
    },
    {
      label: 'Critical alerts',
      value: number(alerts?.available === false ? 0 : alerts?.count),
      detail: 'BP and SpO2 out of range',
      tone: 'danger',
      Icon: MedicalIcon,
    },
  ] as const

  const care = [
    {
      label: 'Care plan adherence',
      value: percent(adherencePct),
      detail:
        (adherencePct > 0 || onPlan) && (onPlan == null || patientsOnPlanTotal == null)
          ? 'Patient counts unavailable'
          : t('{{current}} of {{total}} patients on plan', {
              current: number(onPlan),
              total: number(patientsOnPlanTotal),
            }),
      progress: adherencePct,
      progressColor: 'success',
      comingSoon: adherence?.available === false,
    },
    {
      label: 'Patients at risk',
      value: number(risk?.count),
      detail:
        t('{{rising}} rising BP · {{adherence}} low adherence', {
          rising: number(risk?.reasons?.risingBp),
          adherence: number(risk?.reasons?.lowAdherence),
        }) + approximate(risk?.approximate),
      progress: 0,
      progressColor: 'warning',
      comingSoon: false,
    },
    {
      label: 'Overdue follow-ups',
      value: number(overdueCount),
      detail:
        overdueCount > 0 && totalOpen == null
          ? t('{{overdue}} open tasks overdue', { overdue: number(overdueCount) })
          : t('{{overdue}} of {{total}} open tasks overdue', {
              overdue: number(overdueCount),
              total: number(totalOpen),
            }),
      progress: totalOpen ? (overdueCount / totalOpen) * 100 : 0,
      progressColor: 'danger',
      comingSoon: overdue?.available === false,
    },
  ] as const
  const careMetricsComingSoon = alerts?.available === false || care.some((item) => item.comingSoon)

  const services = dashboard?.completedServices
  const serviceMetrics = [
    services?.rpmSetup,
    services?.education,
    services?.monitoring,
    undefined,
    services?.ccm,
  ]
  const completed = serviceMetrics.map((service) => service?.completed ?? 0)
  const scheduled = serviceMetrics.map((service) => service?.scheduled ?? 0)

  const timeToReviewComingSoon = dashboard?.timeToReview?.available === false
  const reviewLabels = reviewDates(dateRange, period)
  const reviewValues = Array<number>(Math.max(2, reviewLabels.length)).fill(0)

  const patientList = (dashboard?.patients?.rows ?? []).map((patient) => {
    const latestReading = patient.latestReading

    const firstName = patient.firstName ?? ''
    const lastName = patient.lastName ?? ''

    const fullName = `${firstName} ${lastName}`.trim() || t('Unknown patient')

    return {
      id: patient.patientId,
      name: fullName,

      initial: patient.initials || `${firstName.charAt(0)}${lastName.charAt(0)}` || '?',

      age: patient.ageYears ?? null,

      condition: patient.condition ?? '—',

      program: patient.programs?.join(' · ') || '—',

      reading: latestReading?.displayValue || 'No readings',

      device: latestReading?.deviceLabel || latestReading?.deviceModel || 'No device',

      when: formatReadingDate(latestReading?.recordedAt ?? latestReading?.receivedAt),

      status: patient.status,
    }
  })

  const visiblePatients = patientList.filter(
    (patient) =>
      matchesStatus(statusFilter, patient.status) &&
      matchesQuery(query, [
        patient.name,
        patient.program,
        patient.condition,
        patient.device,
        patient.status,
        patient.reading,
      ]),
  )

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {t('Remote Patient Monitoring')}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {t('Enrollment, device readings, and care follow-through.')}
          </p>
        </div>
        <div className="flex  flex-row items-center gap-3">
          {scope.isSuperAdmin && (
            <OrganizationChoice
              value={organizationId ?? ''}
              icon={<Building2 size={17} className="admin-icon-amber" />}
              options={(organizations.data ?? []).map((org) => ({
                id: org.id,
                label: org.name,
              }))}
              disabled={!organizations.data?.length}
              onValueChange={setSelectedOrganizationId}
            />
          )}

          <DateRangePicker
            aria-label={t('Dashboard date range')}
            value={dateRange}
            onChange={handleDateRangeChange}
            maxValue={today(getLocalTimeZone())}
            className="w-[260px] max-w-full"
          >
            <DateField.Group className="h-9 rounded-lg border border-separator bg-surface px-2">
              <DateField.InputContainer>
                <DateField.Input slot="start">
                  {(segment) => <DateField.Segment segment={segment} />}
                </DateField.Input>

                <DateRangePicker.RangeSeparator />

                <DateField.Input slot="end">
                  {(segment) => <DateField.Segment segment={segment} />}
                </DateField.Input>
              </DateField.InputContainer>

              <DateField.Suffix>
                <DateRangePicker.Trigger>
                  <DateRangePicker.TriggerIndicator />
                </DateRangePicker.Trigger>
              </DateField.Suffix>
            </DateField.Group>

            <DateRangePicker.Popover className="p-3">
              <RangeCalendar aria-label={t('Choose dashboard date range')}>
                <RangeCalendar.Header>
                  <RangeCalendar.YearPickerTrigger>
                    <RangeCalendar.YearPickerTriggerHeading />
                    <RangeCalendar.YearPickerTriggerIndicator />
                  </RangeCalendar.YearPickerTrigger>

                  <RangeCalendar.NavButton slot="previous" />
                  <RangeCalendar.NavButton slot="next" />
                </RangeCalendar.Header>

                <RangeCalendar.Grid>
                  <RangeCalendar.GridHeader>
                    {(day) => <RangeCalendar.HeaderCell>{day}</RangeCalendar.HeaderCell>}
                  </RangeCalendar.GridHeader>

                  <RangeCalendar.GridBody>
                    {(date) => <RangeCalendar.Cell date={date} />}
                  </RangeCalendar.GridBody>
                </RangeCalendar.Grid>
              </RangeCalendar>
            </DateRangePicker.Popover>
          </DateRangePicker>

          <ToggleButtonGroup
            disallowEmptySelection
            selectedKeys={new Set(isCustomDateRange ? [] : [period])}
            selectionMode="single"
            size="sm"
            onSelectionChange={(keys) => {
              const next = Array.from(keys)[0]

              if (next) {
                handlePeriodChange(String(next) as Period)
              }
            }}
          >
            {periods.map((item) => (
              <ToggleButton key={item} id={item}>
                {t(periodLabel[item])}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </div>
      </div>

      {hasNoOrganizations && (
        <EmptyState className="py-4 text-center">{t('No organizations available.')}</EmptyState>
      )}
      {(isError || organizations.isError) && (
        <p role="alert" className="text-sm text-danger">
          {t('Unable to load records.')}
        </p>
      )}
      {isDashboardLoading ? (
        <OverviewLoading />
      ) : (
        <>
          {/* -------------------------------------------------- */}
          {/* RPM SUMMARY */}
          {/* -------------------------------------------------- */}

          <section>
            <SectionHeading
              description="Who is enrolled, and whether devices are checking in."
              title="RPM summary"
            />

            <div className="grid gap-4 lg:grid-cols-3">
              {rpm.map(({ label, value, detail, tone, Icon }) => (
                <Card
                  key={label}
                  className="border border-separator bg-surface"
                  style={{ ...panelStyle, padding: 20 }}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-sm text-muted">
                      <MetricIcon>
                        <Icon size={15} />
                      </MetricIcon>

                      {t(label)}
                    </div>

                    <span title={t('Trend data unavailable')}>
                      <StatusChip color="default">{percent(0)}</StatusChip>
                    </span>
                  </div>

                  <div className="mt-4 flex items-end justify-between gap-4">
                    <div>
                      <p className="text-3xl font-semibold tracking-tight">{value}</p>

                      <p className="mt-1 text-sm text-muted">{t(detail)}</p>
                    </div>

                    <Sparkline color={sparkColor[tone]} values={flatTrend} />
                  </div>
                </Card>
              ))}
            </div>
          </section>

          {/* -------------------------------------------------- */}
          {/* CARE MANAGEMENT SUMMARY */}
          {/* -------------------------------------------------- */}

          <section>
            <div className="flex items-start justify-between gap-3">
              <SectionHeading
                description="Plans, rising risk, and calls that still need a clinician."
                title="Care management summary"
              />

              {careMetricsComingSoon ? <StatusChip color="default">Coming soon</StatusChip> : null}
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              {care.map((item) => (
                <Card
                  key={item.label}
                  className="border border-separator bg-surface"
                  style={{ ...panelStyle, padding: 20 }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm text-muted">{t(item.label)}</p>

                    {item.comingSoon && <StatusChip color="default">Coming soon</StatusChip>}
                  </div>

                  <p className="mt-3 text-3xl font-semibold tracking-tight">{item.value}</p>

                  <ProgressBar
                    aria-label={t(item.label)}
                    className="mt-4"
                    color={item.progressColor}
                    value={Math.min(100, Math.max(0, item.progress))}
                  >
                    <ProgressBar.Track
                      style={{
                        borderRadius: 999,
                        height: 6,
                      }}
                    >
                      <ProgressBar.Fill style={{ borderRadius: 999 }} />
                    </ProgressBar.Track>
                  </ProgressBar>

                  <p className="mt-3 text-sm text-muted">{t(item.detail)}</p>
                </Card>
              ))}
            </div>
          </section>

          {/* -------------------------------------------------- */}
          {/* COMPLETED SERVICES + TIME TO REVIEW */}
          {/* -------------------------------------------------- */}

          <section className="grid items-start gap-4 xl:grid-cols-2">
            <Card
              className="border border-separator bg-surface"
              style={{ ...panelStyle, padding: 20 }}
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold">{t('Completed services')}</h2>

                  <p className="text-sm text-muted">
                    {t('Finished work against what was scheduled.')}
                  </p>
                </div>

                <ChartLegend
                  items={[
                    {
                      label: 'Completed',
                      color: 'var(--foreground)',
                    },
                    {
                      label: 'Scheduled',
                      color: 'var(--accent)',
                    },
                  ]}
                />
              </div>

              <ServiceBarChart completed={completed} labels={serviceLabels} scheduled={scheduled} />
            </Card>

            <Card
              className="border border-separator bg-surface"
              style={{ ...panelStyle, padding: 20 }}
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold">{t('Time to review')}</h2>

                  <p className="text-sm text-muted">
                    {t('Hours from a device reading to clinician review.')}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  {timeToReviewComingSoon ? (
                    <StatusChip color="default">Coming soon</StatusChip>
                  ) : null}

                  <ChartLegend
                    items={[
                      {
                        label: 'Typical',
                        color: 'var(--foreground)',
                      },
                      {
                        label: 'Delayed',
                        color: 'var(--accent)',
                      },
                      {
                        label: 'Escalated',
                        color: 'var(--danger)',
                      },
                    ]}
                  />
                </div>
              </div>

              <ComplianceChart
                labels={reviewLabels}
                series={[
                  {
                    name: 'Typical',
                    color: 'var(--foreground)',
                    values: reviewValues,
                  },
                  {
                    name: 'Delayed',
                    color: 'var(--accent)',
                    values: reviewValues,
                  },
                  {
                    name: 'Escalated',
                    color: 'var(--danger)',
                    values: reviewValues,
                  },
                ]}
              />
            </Card>
          </section>

          {/* -------------------------------------------------- */}
          {/* PATIENT SUMMARY */}
          {/* -------------------------------------------------- */}

          <section>
            <Card
              className="border border-separator bg-surface"
              style={{ ...panelStyle, padding: 20 }}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold">{t('Patient summary')}</h2>

                  <p className="text-sm text-muted">
                    {t('Latest device reading for patients in RPM and care management.')}
                  </p>
                </div>

                <ToggleButtonGroup
                  disallowEmptySelection
                  selectedKeys={new Set([statusFilter])}
                  selectionMode="single"
                  size="sm"
                  onSelectionChange={(keys) => {
                    const next = Array.from(keys)[0]

                    if (next) {
                      setStatusFilter(String(next) as StatusFilter)
                    }
                  }}
                >
                  {statusFilters.map((filter) => (
                    <ToggleButton key={filter} id={filter}>
                      {t(filter === 'all' ? 'All' : filter)}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
              </div>

              {visiblePatients.length === 0 ? (
                <EmptyState className="py-10 text-center text-sm text-muted">
                  {t('No patients match the current search or status.')}
                </EmptyState>
              ) : (
                <ul className="mt-4">
                  {visiblePatients.map((patient, index) => (
                    <li key={patient.id}>
                      {index > 0 ? <Separator /> : null}

                      <div className="grid items-center gap-3 py-3 sm:grid-cols-[1.4fr_0.8fr_1fr_auto]">
                        <div className="flex items-center gap-3">
                          <Avatar size="sm">
                            <Avatar.Fallback>{patient.initial}</Avatar.Fallback>
                          </Avatar>

                          <div>
                            <p className="font-medium">{patient.name}</p>

                            <p className="text-sm text-muted">
                              {patient.age != null
                                ? t('{{count}} years', { count: patient.age })
                                : t('Age unavailable')}
                              {' · '}
                              {t(patient.condition)}
                            </p>
                          </div>
                        </div>

                        <p className="text-sm text-muted">{t(patient.program)}</p>

                        <div>
                          <p className="text-sm font-medium">{t(patient.reading)}</p>

                          <p className="text-xs text-muted">
                            {t(patient.device)} · {t(patient.when)}
                          </p>
                        </div>

                        <StatusChip color={statusColor(patient.status)}>
                          {patient.status}
                        </StatusChip>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </section>
        </>
      )}
    </div>
  )
}
