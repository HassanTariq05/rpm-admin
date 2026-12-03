import {
  measurement,
  readingLabel,
  readingTimestamp,
  sourceLabel,
} from '@/features/device-readings/readings'
import { translate as t } from '@/i18n'
import { encounterDate } from './encounter-document'
import {
  deviceReadingSchema,
  type DeviceReading,
} from '@/services/reading-services/reading-services'
import type { RpmNoteDetail } from '@/services/reading-services/rpm-note-service'

export function attachedReadingData(row: Record<string, unknown>) {
  return row.reading && typeof row.reading === 'object'
    ? (row.reading as Record<string, unknown>)
    : row
}

export function readingId(row: Record<string, unknown>) {
  const raw = row.readingId ?? attachedReadingData(row).id ?? row.id
  if (typeof raw !== 'number' && (typeof raw !== 'string' || !/^\d+$/.test(raw))) return undefined
  const id = Number(raw)
  return Number.isSafeInteger(id) && id > 0 ? id : undefined
}

export async function resolveAttachedReadings(
  attachments: NonNullable<RpmNoteDetail['readings']>,
  loadPage: (
    page: number,
  ) => Promise<{ readings: DeviceReading[]; page: number; pageSize: number; total: number }>,
) {
  const pending = new Set<number>()
  const resolved = new Map<number, DeviceReading>()
  for (const row of attachments) {
    const id = readingId(row)
    if (id == null) throw new Error('An attached reading is missing its ID.')
    const reading = deviceReadingSchema.safeParse(attachedReadingData(row))
    if (reading.success && readingId(reading.data) === id) resolved.set(id, reading.data)
    else pending.add(id)
  }
  for (const id of resolved.keys()) pending.delete(id)
  for (let page = 1; pending.size; page++) {
    const results = await loadPage(page)
    if (results.page !== page) throw new Error('Could not load the attached readings.')
    for (const reading of results.readings) {
      const id = readingId(reading)
      if (id != null && pending.delete(id)) resolved.set(id, reading)
    }
    if (!results.readings.length || page * results.pageSize >= results.total) break
  }
  if (pending.size) throw new Error('Some attached readings could not be loaded.')
  return [...resolved.values()]
}

export function readingLine(reading: DeviceReading) {
  const { value, unit, secondary } = measurement(reading)
  const time = readingTimestamp(reading, 'recorded')
  return [
    t(readingLabel(reading.readingType)),
    [value, unit, secondary].filter(Boolean).join(' '),
    time == null ? '—' : encounterDate(new Date(time).toISOString()),
    reading.deviceModel || t(sourceLabel(reading.source)),
  ].join(' · ')
}
