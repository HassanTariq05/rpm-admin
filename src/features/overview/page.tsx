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
import { getLocalTimeZone, today, type DateValue } from '@internationalized/date'
import { useState, type CSSProperties, type ReactNode } from 'react'

import { ChartLegend, ComplianceChart, ServiceBarChart, Sparkline } from './charts'

import { useOverview } from './overview-context'

import {
  matchesQuery,
  matchesStatus,
  patients,
  periodLabel,
  periods,
  snapshots,
  statusColor,
  statusFilters,
  type Period,
  type StatusFilter,
} from './data'

import { HeartIcon, MedicalIcon, UsersIcon } from './icons'
import { useAuthStore } from '@/stores/auth-store'
import { useOverviewDashboard } from '@/hooks/use-overview'
import { useAdminScope } from '@/hooks/use-administration'
import { OrganizationChoice } from './organization-choice'
import { Building2 } from 'lucide-react'
import { useOrganizations } from '@/hooks/use-organizations'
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
  // Supports period values such as 7d, 30d, 90d.
  const parsedDays = Number(String(period).match(/\d+/)?.[0])
  const days = Number.isFinite(parsedDays) && parsedDays > 0 ? parsedDays : 30

  const end = today(getLocalTimeZone())

  return {
    start: end.subtract({ days: days - 1 }),
    end,
  }
}

function SectionHeading({ description, title }: { description: string; title: string }) {
  return (
    <div className="mb-3">
      <h2 className="text-base font-semibold tracking-tight">{title}</h2>
      <p className="text-sm text-muted">{description}</p>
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
      <Chip.Label>{children}</Chip.Label>
    </Chip>
  )
}

function normalizeLabel(label: string) {
  return label.toLowerCase().replace(/[^a-z0-9]/g, '')
}

type RpmMetricKey = 'activeRpmPatients' | 'enrolledThisMonth' | 'readingsCapturePct'

function getRpmMetricKey(label: string, index: number): RpmMetricKey | undefined {
  const normalized = normalizeLabel(label)

  if (normalized.includes('enroll')) {
    return 'enrolledThisMonth'
  }

  if (
    normalized.includes('reading') ||
    normalized.includes('capture') ||
    normalized.includes('compliance')
  ) {
    return 'readingsCapturePct'
  }

  if (normalized.includes('active') || normalized.includes('patient')) {
    return 'activeRpmPatients'
  }

  // Fallback for the existing three-card RPM layout.
  return ['activeRpmPatients', 'enrolledThisMonth', 'readingsCapturePct'][index] as
    RpmMetricKey | undefined
}

type CareMetricKey = 'criticalAlerts' | 'carePlanAdherence' | 'patientsAtRisk' | 'overdueFollowUps'

function getCareMetricKey(label: string): CareMetricKey | undefined {
  const normalized = normalizeLabel(label)

  if (normalized.includes('critical') && normalized.includes('alert')) {
    return 'criticalAlerts'
  }

  if (normalized.includes('careplan') || normalized.includes('adherence')) {
    return 'carePlanAdherence'
  }

  if (normalized.includes('overdue') || normalized.includes('followup')) {
    return 'overdueFollowUps'
  }

  if (normalized.includes('risk')) {
    return 'patientsAtRisk'
  }

  return undefined
}

type ServiceKey = 'rpmSetup' | 'education' | 'monitoring' | 'ccm'

function getServiceKey(label: string, index: number): ServiceKey {
  const normalized = normalizeLabel(label)

  if (normalized.includes('setup')) {
    return 'rpmSetup'
  }

  if (normalized.includes('education')) {
    return 'education'
  }

  if (normalized.includes('monitor')) {
    return 'monitoring'
  }

  if (normalized.includes('ccm')) {
    return 'ccm'
  }

  return ['rpmSetup', 'education', 'monitoring', 'ccm'][index] as ServiceKey
}

type DateValueRange = {
  start: DateValue
  end: DateValue
}

function formatReadingDate(value?: string | null) {
  if (!value) return 'No recent reading'

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return 'Unknown date'
  }

  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export function OverviewPage() {
  const { query, setStatusFilter, statusFilter } = useOverview()

  const [period, setPeriod] = useState<Period>('30d')
  const [isCustomDateRange, setIsCustomDateRange] = useState(false)

  const [dateRange, setDateRange] = useState<DateValueRange>(() => getPeriodDateRange('30d'))

  const [selectedOrganizationId, setSelectedOrganizationId] = useState('')

  const { auth } = useAuthStore()

  const scope = useAdminScope()
  const organizations = useOrganizations(scope.isSuperAdmin)

  const authOrganizationId = auth?.user?.organisation?.id ?? auth?.user?.organization?.id ?? null

  const organizationId: any = scope.isSuperAdmin
    ? selectedOrganizationId || organizations.data?.[0]?.id || null
    : authOrganizationId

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

  const {
    data: dashboardData,
    isLoading,
    isFetching,
    isError,
  } = useOverviewDashboard(organizationId, from, to)
  const isOrganizationLoading = scope.isSuperAdmin && organizations.isLoading

  const hasNoOrganizations =
    scope.isSuperAdmin &&
    !organizations.isLoading &&
    organizations.data !== undefined &&
    organizations.data.length === 0

  const isDashboardLoading =
    isOrganizationLoading || isLoading || isFetching || (!organizationId && !hasNoOrganizations)

  const snapshot = snapshots[period]

  const dashboard: any = !isError && !isLoading ? dashboardData : undefined

  // -------------------------------------------------------
  // RPM SUMMARY
  // -------------------------------------------------------

  const rpm = snapshot.rpm.map((item, index) => {
    if (!dashboard) return item

    const metricKey = getRpmMetricKey(item.label, index)

    switch (metricKey) {
      case 'activeRpmPatients': {
        return {
          ...item,
          value: String(dashboard.kpis.activeRpmPatients.count),
        }
      }

      case 'enrolledThisMonth': {
        return {
          ...item,
          value: String(dashboard.kpis.enrolledThisMonth.count),
        }
      }

      case 'readingsCapturePct': {
        const metric = dashboard.kpis.readingsCapturePct

        return {
          ...item,
          value: `${metric.pct}%`,
          detail: `${metric.actualDays} of ${metric.expectedDays} expected reading-days${
            metric.approximate ? ' · Approximate' : ''
          }`,
        }
      }

      default:
        return item
    }
  })

  // -------------------------------------------------------
  // CARE MANAGEMENT SUMMARY
  // -------------------------------------------------------

  const care = snapshot.care.map((item) => {
    if (!dashboard) return item

    const metricKey = getCareMetricKey(item.label)

    switch (metricKey) {
      case 'criticalAlerts': {
        const metric = dashboard.kpis.criticalAlerts

        if (!metric.available) {
          return { ...item, comingSoon: true }
        }

        return {
          ...item,
          comingSoon: false,
          value: String(metric.count ?? item.value),
        }
      }

      case 'carePlanAdherence': {
        const metric = dashboard.kpis.carePlanAdherence

        if (!metric.available) {
          return { ...item, comingSoon: true }
        }

        return {
          ...item,
          comingSoon: false,
          value: metric.pct != null ? `${metric.pct}%` : item.value,
          detail:
            metric.onPlan != null && metric.total != null
              ? `${metric.onPlan} of ${metric.total} patients on plan`
              : item.detail,
        }
      }

      case 'patientsAtRisk': {
        const metric = dashboard.kpis.patientsAtRisk

        return {
          ...item,
          comingSoon: false,
          value: String(metric.count),
          detail: `${metric.reasons.risingBp} rising BP · ${metric.reasons.lowAdherence} low adherence${
            metric.approximate ? ' · Approximate' : ''
          }`,
        }
      }

      case 'overdueFollowUps': {
        const metric = dashboard.kpis.overdueFollowUps

        if (!metric.available) {
          return { ...item, comingSoon: true }
        }

        return {
          ...item,
          comingSoon: false,
          value: metric.openOverdue != null ? String(metric.openOverdue) : item.value,
          detail:
            metric.openOverdue != null && metric.totalOpen != null
              ? `${metric.openOverdue} of ${metric.totalOpen} open tasks overdue`
              : item.detail,
        }
      }

      default:
        return { ...item, comingSoon: false }
    }
  })

  // These are unavailable metrics within the care management section.
  const careMetricsComingSoon = Boolean(
    dashboard &&
    (dashboard.kpis.criticalAlerts.available === false ||
      dashboard.kpis.carePlanAdherence.available === false ||
      dashboard.kpis.overdueFollowUps.available === false),
  )

  // -------------------------------------------------------
  // COMPLETED SERVICES
  // -------------------------------------------------------

  const services = dashboard
    ? {
        ...snapshot.services,

        completed: snapshot.services.labels.map((label, index) => {
          const serviceKey = getServiceKey(label, index)

          return dashboard.completedServices[serviceKey].completed ?? 0
        }),

        // Preserve null instead of inserting mock scheduled values.
        scheduled: snapshot.services.labels.map((label, index) => {
          const serviceKey = getServiceKey(label, index)

          return dashboard.completedServices[serviceKey].scheduled
        }),
      }
    : snapshot.services
  // Keep all original chart labels, trend data, and sparklines.
  const viewSnapshot = {
    ...snapshot,
    rpm,
    care,
    services,
  }

  // -------------------------------------------------------
  // TIME TO REVIEW
  // -------------------------------------------------------

  const timeToReviewComingSoon = dashboard?.timeToReview?.available === false

  // When unavailable, preserve the complete mock chart data.
  const compliance = snapshot.compliance

  // -------------------------------------------------------
  // PATIENT SUMMARY
  // -------------------------------------------------------

  const apiPatients: any = dashboard?.patients?.rows?.map((patient: any) => {
    const latestReading: any = patient.latestReading

    const firstName = patient.firstName ?? ''
    const lastName = patient.lastName ?? ''

    const fullName = `${firstName} ${lastName}`.trim() || 'Unknown patient'

    return {
      name: fullName,

      initial: patient.initials || `${firstName.charAt(0)}${lastName.charAt(0)}` || '?',

      age: patient.ageYears ?? null,

      condition: patient.condition ?? '—',

      program: patient.programs?.join(' · ') || '—',

      reading: latestReading?.displayValue || 'No readings',

      device: latestReading?.deviceLabel || latestReading?.deviceModel || 'No device',

      when: formatReadingDate(latestReading?.recordedAt ?? latestReading?.receivedAt),

      status: patient.status as (typeof patients)[number]['status'],
    }
  })

  // API patients when available; otherwise keep existing mock patients.
  const patientList = apiPatients ?? patients

  const visiblePatients: any = patientList.filter(
    (patient: any) =>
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
          <h1 className="text-2xl font-semibold tracking-tight">Remote Patient Monitoring</h1>
          <p className="mt-1 text-sm text-muted">
            Enrollment, device readings, and care follow-through.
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
            aria-label="Dashboard date range"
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
              <RangeCalendar aria-label="Choose dashboard date range">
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
                {periodLabel[item]}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </div>
      </div>

      {hasNoOrganizations ? (
        <EmptyState className="py-16 text-center">No organizations available.</EmptyState>
      ) : isDashboardLoading ? (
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
              {viewSnapshot.rpm.map((item, index) => {
                const icons = [UsersIcon, HeartIcon, MedicalIcon]

                const Icon = icons[index] ?? UsersIcon

                return (
                  <Card
                    key={item.label}
                    className="border border-separator bg-surface"
                    style={{ ...panelStyle, padding: 20 }}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-sm text-muted">
                        <MetricIcon>
                          <Icon size={15} />
                        </MetricIcon>

                        {item.label}
                      </div>

                      {item.trend ? (
                        <StatusChip color={item.trend.color}>{item.trend.label}</StatusChip>
                      ) : null}
                    </div>

                    <div className="mt-4 flex items-end justify-between gap-4">
                      <div>
                        <p className="text-3xl font-semibold tracking-tight">{item.value}</p>

                        <p className="mt-1 text-sm text-muted">{item.detail}</p>
                      </div>

                      <Sparkline color={sparkColor[item.tone]} values={item.spark} />
                    </div>
                  </Card>
                )
              })}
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
              {viewSnapshot.care.map((item) => (
                <Card
                  key={item.label}
                  className="border border-separator bg-surface"
                  style={{ ...panelStyle, padding: 20 }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm text-muted">{item.label}</p>

                    {'comingSoon' in item && item.comingSoon && (
                      <StatusChip color="default">Coming soon</StatusChip>
                    )}
                  </div>

                  <p className="mt-3 text-3xl font-semibold tracking-tight">{item.value}</p>

                  {item.progress != null ? (
                    <ProgressBar
                      aria-label={item.label}
                      className="mt-4"
                      color={item.progressColor}
                      value={item.progress}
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
                  ) : null}

                  <p className="mt-3 text-sm text-muted">{item.detail}</p>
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
                  <h2 className="text-base font-semibold">Completed services</h2>

                  <p className="text-sm text-muted">Finished work against what was scheduled.</p>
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

              <ServiceBarChart
                completed={viewSnapshot.services.completed}
                labels={viewSnapshot.services.labels}
                scheduled={viewSnapshot.services.scheduled}
              />
            </Card>

            <Card
              className="border border-separator bg-surface"
              style={{ ...panelStyle, padding: 20 }}
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold">Time to review</h2>

                  <p className="text-sm text-muted">
                    Hours from a device reading to clinician review.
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
                labels={compliance.labels}
                series={[
                  {
                    name: 'Typical',
                    color: 'var(--foreground)',
                    values: compliance.onTime,
                  },
                  {
                    name: 'Delayed',
                    color: 'var(--accent)',
                    values: compliance.late,
                  },
                  {
                    name: 'Escalated',
                    color: 'var(--danger)',
                    values: compliance.missed,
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
                  <h2 className="text-base font-semibold">Patient summary</h2>

                  <p className="text-sm text-muted">
                    Latest device reading for patients in RPM and care management.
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
                      {filter === 'all' ? 'All' : filter}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
              </div>

              {visiblePatients.length === 0 ? (
                <EmptyState className="py-10 text-center text-sm text-muted">
                  No patients match the current search or status.
                </EmptyState>
              ) : (
                <ul className="mt-4">
                  {visiblePatients.map((patient: any, index: number) => (
                    <li key={patient.name}>
                      {index > 0 ? <Separator /> : null}

                      <div className="grid items-center gap-3 py-3 sm:grid-cols-[1.4fr_0.8fr_1fr_auto]">
                        <div className="flex items-center gap-3">
                          <Avatar size="sm">
                            <Avatar.Fallback>{patient.initial}</Avatar.Fallback>
                          </Avatar>

                          <div>
                            <p className="font-medium">{patient.name}</p>

                            <p className="text-sm text-muted">
                              {patient.age != null ? `${patient.age} years` : 'Age unavailable'}
                              {' · '}
                              {patient.condition}
                            </p>
                          </div>
                        </div>

                        <p className="text-sm text-muted">{patient.program}</p>

                        <div>
                          <p className="text-sm font-medium">{patient.reading}</p>

                          <p className="text-xs text-muted">
                            {patient.device} · {patient.when}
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
