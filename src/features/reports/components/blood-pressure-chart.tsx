import { useState } from 'react'
import { useMemo } from 'react'
import {
  CartesianGrid,
  Cell,
  Line,
  ReferenceArea,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts'
import { dateFormatter, translate as t } from '@/i18n'
import {
  formatPressure,
  pressureBands,
  pressureCategory,
  pressureDate,
  pressureSeries,
  type PressureReading,
} from '../blood-pressure-report'

import './chart.css'

const shortDate = dateFormatter({ month: 'short', day: 'numeric' })

type ChartView = 'trend' | 'scatter'

function PressureTooltip({ active, payload, device }: TooltipContentProps & { device: string }) {
  const reading = payload?.[0]?.payload as PressureReading | undefined

  if (!active || !reading) return null

  const band = pressureBands[pressureCategory(reading)]

  return (
    <div className="monitoring-tooltip">
      <div className="monitoring-tooltip-heading">
        <strong>
          {formatPressure(reading)} <small>mmHg</small>
        </strong>
        <span className="monitoring-band">
          <span className="monitoring-swatch" style={{ background: band.color }} />
          {t(band.label)}
        </span>
      </div>
      <p>{pressureDate.format(reading.timestamp)}</p>
      <p>
        {t('Pulse {{value}}', { value: `${reading.pulse} bpm` })} · {device}
      </p>
    </div>
  )
}

function ChartViewToggle({
  view,
  onChange,
}: {
  view: ChartView
  onChange: (view: ChartView) => void
}) {
  return (
    <div className="monitoring-chart-toggle" role="group" aria-label={t('Chart view')}>
      <button
        type="button"
        className={view === 'trend' ? 'is-active' : ''}
        aria-pressed={view === 'trend'}
        onClick={() => onChange('trend')}
      >
        <span className="monitoring-toggle-icon">↗</span>
        {t('Trend')}
      </button>

      <button
        type="button"
        className={view === 'scatter' ? 'is-active' : ''}
        aria-pressed={view === 'scatter'}
        onClick={() => onChange('scatter')}
      >
        <span className="monitoring-toggle-icon">⠿</span>
        {t('Scatter')}
      </button>
    </div>
  )
}

function PressureTrendChart({ readings, device }: { readings: PressureReading[]; device: string }) {
  return (
    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
      <LineChart
        data={readings}
        aria-label={t('Blood pressure trend')}
        accessibilityLayer
        margin={{ top: 8, right: 15, bottom: 4, left: 1 }}
      >
        <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 5" />

        <XAxis
          dataKey="timestamp"
          type="number"
          scale="time"
          domain={['dataMin', 'dataMax']}
          tickFormatter={(value: number) => shortDate.format(value)}
          minTickGap={25}
          tickMargin={10}
          tickLine={false}
          axisLine={false}
          tick={{ fill: 'var(--muted)', fontSize: 11 }}
        />

        <YAxis
          domain={[40, 200]}
          ticks={[40, 80, 120, 160, 200]}
          width={36}
          tickLine={false}
          axisLine={false}
          tick={{ fill: 'var(--muted)', fontSize: 11 }}
        />

        <Tooltip
          content={(props) => <PressureTooltip {...props} device={device} />}
          cursor={{ stroke: 'var(--muted)', strokeDasharray: '4 4' }}
          isAnimationActive={false}
        />

        {pressureSeries.map(({ key, label, color }) => (
          <Line
            key={key}
            dataKey={key}
            name={t(label)}
            stroke={color}
            strokeWidth={2}
            strokeDasharray={key === 'diastolic' ? '5 4' : undefined}
            isAnimationActive={false}
            dot={({ cx, cy, payload, index }) => {
              const reading = payload as PressureReading

              return (
                <circle
                  key={`${reading.timestamp}-${index}`}
                  cx={cx}
                  cy={cy}
                  r={4}
                  fill={pressureBands[pressureCategory(reading)].color}
                  stroke="var(--panel)"
                  strokeWidth={1}
                />
              )
            }}
            activeDot={({ cx, cy, payload }) => (
              <circle
                cx={cx}
                cy={cy}
                r={6}
                fill={pressureBands[pressureCategory(payload as PressureReading)].color}
                stroke="var(--panel)"
                strokeWidth={2}
              />
            )}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  )
}

type ScatterBounds = {
  xMin: number
  xMax: number
  yMin: number
  yMax: number
}

type ScatterZone = {
  x1: number
  x2: number
  y1: number
  y2: number
  color: string
}

function getScatterBounds(readings: PressureReading[]): ScatterBounds {
  const systolic = readings.map((r) => r.systolic)
  const diastolic = readings.map((r) => r.diastolic)

  return {
    xMin: Math.floor((Math.min(...systolic) - 10) / 10) * 10,
    xMax: Math.ceil((Math.max(...systolic) + 10) / 10) * 10,
    yMin: Math.floor((Math.min(...diastolic) - 10) / 10) * 10,
    yMax: Math.ceil((Math.max(...diastolic) + 10) / 10) * 10,
  }
}

function buildScatterZones(readings: PressureReading[], bounds: ScatterBounds): ScatterZone[] {
  if (!readings.length) return []

  const template = readings[0]!
  const zones: ScatterZone[] = []
  let active = new Map<string, ScatterZone>()

  // Evaluate the existing category rules across the chart area.
  // Adjacent cells with the same category are merged into rectangles.
  const colorAt = (systolic: number, diastolic: number) =>
    pressureBands[
      pressureCategory({
        ...template,
        systolic,
        diastolic,
      })
    ].color

  for (let y = bounds.yMin; y < bounds.yMax; y += 1) {
    const runs: ScatterZone[] = []

    let startX = bounds.xMin
    let color = colorAt(startX + 0.5, y + 0.5)

    for (let x = bounds.xMin + 1; x < bounds.xMax; x += 1) {
      const nextColor = colorAt(x + 0.5, y + 0.5)

      if (nextColor !== color) {
        runs.push({
          x1: startX,
          x2: x,
          y1: y,
          y2: y + 1,
          color,
        })

        startX = x
        color = nextColor
      }
    }

    runs.push({
      x1: startX,
      x2: bounds.xMax,
      y1: y,
      y2: y + 1,
      color,
    })

    const nextActive = new Map<string, ScatterZone>()

    for (const run of runs) {
      const key = `${run.x1}:${run.x2}:${run.color}`
      const previous = active.get(key)

      if (previous) {
        previous.y2 = y + 1
        nextActive.set(key, previous)
      } else {
        nextActive.set(key, run)
      }
    }

    for (const [key, zone] of active) {
      if (!nextActive.has(key)) {
        zones.push(zone)
      }
    }

    active = nextActive
  }

  zones.push(...active.values())

  return zones
}

function PressureScatterChart({
  readings,
  device,
}: {
  readings: PressureReading[]
  device: string
}) {
  const geometry = useMemo(() => {
    if (!readings.length) return null

    const bounds = getScatterBounds(readings)

    return {
      bounds,
      zones: buildScatterZones(readings, bounds),
    }
  }, [readings])

  if (!geometry) return null

  const { bounds, zones } = geometry

  return (
    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
      <ScatterChart
        data={readings}
        aria-label={t('Blood pressure scatter plot')}
        accessibilityLayer
        margin={{ top: 12, right: 18, bottom: 24, left: 16 }}
      >
        <CartesianGrid stroke="var(--border)" strokeDasharray="3 5" />

        {/* Category range backgrounds */}
        {zones.map((zone, index) => (
          <ReferenceArea
            key={index}
            x1={zone.x1}
            x2={zone.x2}
            y1={zone.y1}
            y2={zone.y2}
            fill={zone.color}
            fillOpacity={0.2}
            stroke="none"
          />
        ))}

        <XAxis
          type="number"
          dataKey="systolic"
          name={t('Systolic')}
          unit=" mmHg"
          domain={[bounds.xMin, bounds.xMax]}
          tickCount={6}
          tickLine={false}
          axisLine={false}
          tickMargin={10}
          tick={{ fill: 'var(--muted)', fontSize: 11 }}
          label={{
            value: t('Systolic (mmHg)'),
            position: 'insideBottom',
            offset: -14,
            fill: 'var(--muted)',
            fontSize: 12,
          }}
        />

        <YAxis
          type="number"
          dataKey="diastolic"
          name={t('Diastolic')}
          unit=" mmHg"
          domain={[bounds.yMin, bounds.yMax]}
          tickCount={6}
          width={64}
          tickLine={false}
          axisLine={false}
          tick={{ fill: 'var(--muted)', fontSize: 11 }}
          label={{
            value: t('Diastolic (mmHg)'),
            angle: -90,
            position: 'insideLeft',
            offset: -4,
            style: { textAnchor: 'middle' },
            fill: 'var(--muted)',
            fontSize: 12,
          }}
        />
        <Tooltip
          content={(props) => <PressureTooltip {...props} device={device} />}
          cursor={{
            stroke: 'var(--muted)',
            strokeDasharray: '4 4',
          }}
          isAnimationActive={false}
        />

        <Scatter
          name={t('Blood pressure readings')}
          data={readings}
          dataKey="diastolic"
          isAnimationActive={false}
          shape="circle"
        >
          {readings.map((reading, index) => (
            <Cell
              key={`${reading.timestamp}-${index}`}
              fill={pressureBands[pressureCategory(reading)].color}
              stroke="var(--panel)"
              strokeWidth={2}
            />
          ))}
        </Scatter>
      </ScatterChart>
    </ResponsiveContainer>
  )
}

function PressureCategoryLegend() {
  return (
    <ul className="monitoring-legend" aria-label={t('Blood pressure categories')}>
      {Object.values(pressureBands).map(({ label, color }) => (
        <li key={label}>
          <span className="monitoring-swatch" style={{ background: color }} />
          {t(label)}
        </li>
      ))}
    </ul>
  )
}

export function BloodPressureChart({
  readings,
  device,
}: {
  readings: PressureReading[]
  device: string
}) {
  const [view, setView] = useState<ChartView>('trend')

  return (
    <div className="monitoring-chart">
      <div className="monitoring-chart-toolbar">
        <p className="monitoring-chart-hint">
          {view === 'trend'
            ? t('Track blood pressure readings over time.')
            : t('Compare systolic and diastolic values for each reading.')}
        </p>

        <ChartViewToggle view={view} onChange={setView} />
      </div>

      <div className="monitoring-plot">
        {readings.length === 0 ? (
          <div className="monitoring-chart-empty">{t('No readings available')}</div>
        ) : (
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            {view === 'trend' ? (
              <PressureTrendChart readings={readings} device={device} />
            ) : (
              <PressureScatterChart readings={readings} device={device} />
            )}
          </ResponsiveContainer>
        )}
      </div>

      {view === 'trend' && (
        <ul className="monitoring-legend" aria-label={t('Blood pressure trend')}>
          {pressureSeries.map(({ key, label, color }) => (
            <li key={key}>
              <span
                className="pressure-series-swatch"
                style={{
                  borderColor: color,
                  borderStyle: key === 'diastolic' ? 'dashed' : 'solid',
                }}
              />
              {t(label)}
            </li>
          ))}
        </ul>
      )}

      <PressureCategoryLegend />
    </div>
  )
}
