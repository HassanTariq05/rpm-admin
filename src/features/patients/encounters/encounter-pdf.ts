import { readingLabel } from '@/features/device-readings/readings'
import { createMonitoringPdfDocument } from '@/features/reports/monitoring-pdf'
import { translate as t } from '@/i18n'
import {
  deviceReadingSchema,
  type DeviceReading,
} from '@/services/reading-services/reading-services'
import {
  soapSections,
  type RpmNoteDetail,
  type SoapSection,
} from '@/services/reading-services/rpm-note-service'
import type { PatientRecord } from '@/services/patient-services/patient-services'
import type { NoteLine } from '../report-notes'
import { attachedReadingData, readingId, readingLine } from './encounter-attached-readings'
import {
  encounterDate,
  encounterNoteBlocks,
  encounterNoteMetadata,
  encounterSignature,
  sectionTitles,
  structuredEncounterDetails,
} from './encounter-document'

function noteLine(text: string, bold = false): NoteLine {
  return { spans: [{ text, bold }], indent: 0, quote: false, keepWithNext: bold }
}

export async function createEncounterPdf(
  patient: PatientRecord,
  note: RpmNoteDetail,
  provider: string,
  sections: Record<SoapSection, string>,
  readings: DeviceReading[],
  logo: ArrayBuffer,
) {
  const title = t('RPM clinical note')
  const pdf = await createMonitoringPdfDocument(title, logo)
  const available = new Map(readings.map((reading) => [readingId(reading), reading]))
  const attached = (note.readings ?? []).map((row) => {
    const data = attachedReadingData(row)
    const id = readingId(row)
    const reading =
      (id == null ? undefined : available.get(id)) ?? deviceReadingSchema.safeParse(data).data
    if (reading) return readingLine(reading)
    const label =
      typeof data.readingType === 'string'
        ? t(readingLabel(data.readingType))
        : t('Attached reading')
    const recordedAt = data.recordedAt ?? row.recordedAt
    return [label, recordedAt ? encounterDate(recordedAt) : '', t('Measurement unavailable')]
      .filter(Boolean)
      .join(' · ')
  })
  const stored = structuredEncounterDetails(note)
  const content = soapSections.map((section) => {
    const blocks = encounterNoteBlocks(section, sections[section])
    if (section === 'objective' && attached.length) {
      blocks.push({
        title: t('Attached readings'),
        text: attached.map((line) => `• ${line}`).join('\n'),
      })
    }
    for (const { label, lines } of stored.filter((item) => item.section === section)) {
      blocks.push({ title: label, text: lines.map((line) => `• ${line}`).join('\n') })
    }
    const lines = blocks.flatMap(({ title, text }, index) => [
      ...(index > 0 ? [noteLine('')] : []),
      ...(title ? [noteLine(title, true)] : []),
      ...text.split(/\r?\n/).map((line) => noteLine(line)),
    ])
    return { title: t(sectionTitles[section]), lines: lines.length ? lines : [noteLine('—')] }
  })
  content.push({ title: t('Signature'), lines: [noteLine(encounterSignature(note))] })
  pdf.addOverview(
    encounterNoteMetadata(patient, note, provider),
    undefined,
    content,
    undefined,
    title,
  )
  return pdf.save(title)
}
