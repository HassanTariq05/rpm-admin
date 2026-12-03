import { dateFormatter, translate as t } from '@/i18n'
import type {
  RpmNote,
  RpmNoteDetail,
  SoapSection,
} from '@/services/reading-services/rpm-note-service'
import type { PatientRecord } from '@/services/patient-services/patient-services'
import { patientName } from '../patients'

export const noteStatuses: Record<RpmNote['status'], string> = {
  DRAFT: 'Draft',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
  SIGNED: 'Signed',
  AMENDED: 'Amended',
}

export const sectionTitles: Record<SoapSection, string> = {
  subjective: 'Subjective',
  objective: 'Objective',
  assessment: 'Assessment',
  plan: 'Plan',
}

const dateTime = dateFormatter({ dateStyle: 'medium', timeStyle: 'short' })
export function encounterDate(value: unknown) {
  const time = typeof value === 'string' ? Date.parse(value) : NaN
  return Number.isFinite(time) ? dateTime.format(time) : '—'
}

export function elapsedTime(seconds: number) {
  const total = Math.max(0, Math.floor(seconds))
  return [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60]
    .map((value) => String(value).padStart(2, '0'))
    .join(':')
}

// Structured note writes have no request schemas in the supplied API. Use readable SOAP text
// for this UI's supplemental fields so they also render in other clients of the notes API.
export function readSectionFields(content: string, keys: readonly string[]) {
  const fields: Record<string, string> = {}
  const marker = '\n--- RPM documentation ---\n'
  const boundary = content.lastIndexOf(marker)
  if (boundary < 0) return { narrative: content, fields }
  let current = ''
  for (const line of content.slice(boundary + marker.length).split('\n')) {
    if (line.startsWith('  ') && current) {
      fields[current] += '\n' + line.slice(2)
      continue
    }
    current = keys.find((key) => line.startsWith(key + ': ')) ?? ''
    if (!current) return { narrative: content, fields: {} }
    fields[current] = line.slice(current.length + 2)
  }
  return { narrative: content.slice(0, boundary), fields }
}

export function writeSectionFields(narrative: string, fields: Record<string, string>) {
  const lines = Object.entries(fields).flatMap(([key, value]) =>
    value.length ? [`${key}: ${value.replaceAll('\n', '\n  ')}`] : [],
  )
  return lines.length ? `${narrative}\n--- RPM documentation ---\n${lines.join('\n')}` : narrative
}

export function printableSection(content: string) {
  return content.replace('\n--- RPM documentation ---\n', '\n\n').trim()
}

export const assessmentKeys = ['Diagnoses', 'Treatment plan'] as const
export const planKeys = [
  'Follow-up date',
  'Follow-up interval',
  'Follow-up instructions',
  'Recommended actions',
  'Patient instructions',
  'Encounter time',
] as const

export const primaryFlag = '[Primary] '
export function diagnosisCodeFromLine(line: string) {
  return line.replace(primaryFlag, '').split(' · ', 1).join('')
}

export function encounterNoteMetadata(
  patient: PatientRecord,
  note: RpmNoteDetail,
  provider: string,
) {
  const missing = '—'
  return [
    [t('Patient'), patientName(patient)],
    [t('MRN'), patient.mrn?.trim() || missing],
    [t('Date of birth'), patient.dob?.slice(0, 10) || missing],
    [t('Encounter date'), encounterDate(note.encounterDate)],
    [t('Provider'), provider && provider !== note.providerId ? provider : missing],
    [t('Status'), t(noteStatuses[note.status])],
    [
      t('Recorded duration'),
      note.totalDurationSeconds == null ? missing : elapsedTime(note.totalDurationSeconds),
    ],
  ] as const
}

export function encounterSignature(note: RpmNoteDetail) {
  const signer = note.signatures?.at(-1)
  const signed = Boolean(note.signedAt) || note.status === 'SIGNED'
  const signerName = signed
    ? [signer?.signerName, signer?.providerName]
        .filter((value): value is string => typeof value === 'string')
        .map((value) => value.trim())
        .find((value) => value && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value))
    : undefined
  return [
    note.signedAt ? encounterDate(note.signedAt) : t(signed ? 'Signed' : 'Unsigned'),
    signerName,
  ]
    .filter(Boolean)
    .join(' · ')
}

export type NoteBlock = { title?: string; text: string }

export function encounterNoteBlocks(section: SoapSection, content: string): NoteBlock[] {
  const keys = section === 'assessment' ? assessmentKeys : section === 'plan' ? planKeys : []
  const { narrative, fields } = readSectionFields(content, keys)
  const blocks: NoteBlock[] = narrative.trim() ? [{ text: narrative.trim() }] : []
  for (const key of keys) {
    const value = fields[key]?.trim()
    if (!value) continue
    const text =
      key === 'Diagnoses'
        ? value
            .split('\n')
            .map((line) =>
              line.startsWith(primaryFlag)
                ? `${line.slice(primaryFlag.length)} (${t('Primary')})`
                : line,
            )
            .join('\n')
        : value
    blocks.push({ title: t(key), text })
  }
  return blocks
}

export function structuredEncounterDetails(note: RpmNoteDetail) {
  const definitions = [
    {
      label: 'Recorded diagnoses',
      section: 'assessment',
      rows: note.diagnoses,
      keys: ['code', 'icd10Code', 'description'],
    },
    {
      label: 'Recorded treatment plans',
      section: 'assessment',
      rows: note.treatmentPlans,
      keys: ['content', 'planText', 'status'],
    },
    {
      label: 'Recorded follow-ups',
      section: 'plan',
      rows: note.followups,
      keys: [
        'followupDate',
        'followUpDate',
        'interval',
        'instructions',
        'recommendedActions',
        'patientInstructions',
      ],
    },
  ] as const
  return definitions.flatMap(({ label, section, rows, keys }) => {
    const lines = (rows ?? []).flatMap((row) => {
      const parts = keys.flatMap((key) =>
        typeof row[key] === 'string' && row[key].trim() ? [row[key].trim()] : [],
      )
      return parts.length ? [[...new Set(parts)].join(' · ')] : []
    })
    return lines.length ? [{ label: t(label), section, lines }] : []
  })
}
