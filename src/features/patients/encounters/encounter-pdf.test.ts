// @vitest-environment node
import { readFile } from 'node:fs/promises'
import { PDFDocument } from 'pdf-lib'
import { expect, it } from 'vitest'
import type { RpmNoteDetail } from '@/services/reading-services/rpm-note-service'
import { sampleReadings } from '@/features/device-readings/readings.fixtures'
import {
  encounterNoteBlocks,
  encounterNoteMetadata,
  encounterSignature,
  writeSectionFields,
} from './encounter-document'
import { createEncounterPdf } from './encounter-pdf'

const patient = {
  id: 'private-patient-id',
  firstName: 'Sample',
  lastName: 'Patient',
  dob: '1958-02-25',
  isActive: true,
}
const note = {
  id: 'private-note-id',
  patientId: patient.id,
  organisationId: 'private-org-id',
  providerId: 'private-provider-id',
  status: 'DRAFT',
  encounterDate: '2026-12-03T12:30:00Z',
  readings: [{ readingId: 1 }],
  signatures: [{ providerId: 'private-signer-id' }],
} satisfies RpmNoteDetail

it('separates encounter fields into readable blocks and omits private ID fallbacks', () => {
  const plan = writeSectionFields('Continue monitoring.', {
    'Follow-up date': '2026-12-12',
    'Patient instructions': '• Record your measurements.',
  })
  expect(encounterNoteBlocks('plan', plan)).toEqual([
    { text: 'Continue monitoring.' },
    { title: 'Follow-up date', text: '2026-12-12' },
    { title: 'Patient instructions', text: '• Record your measurements.' },
  ])
  const data = encounterNoteMetadata(patient, note, note.providerId)
  expect(JSON.stringify(data)).not.toContain('private-')
  expect(encounterSignature(note)).toBe('Unsigned')
})

it('generates a paginated clinical note PDF for long documentation', async () => {
  const logo = new Uint8Array(await readFile('public/icon-192.png')).buffer
  const pdf = await createEncounterPdf(
    patient,
    note,
    'Example Provider',
    {
      subjective: 'Discussed use of monitoring equipment.',
      objective: Array.from(
        { length: 42 },
        () => 'Measurements are recorded for clinician review.',
      ).join('\n'),
      assessment: writeSectionFields('Reviewed the available observations.', {
        Diagnoses: '[Primary] I10 · Essential hypertension',
        'Treatment plan': 'Review the measurements at follow-up.',
      }),
      plan: writeSectionFields('• Continue home monitoring.', {
        'Follow-up date': '2026-12-12',
        'Patient instructions': '• Record your measurements.',
      }),
    },
    sampleReadings,
    logo,
  )
  const document = await PDFDocument.load(pdf)
  expect(document.getTitle()).toBe('RPM clinical note')
  expect(document.getPageCount()).toBeGreaterThan(1)
})
