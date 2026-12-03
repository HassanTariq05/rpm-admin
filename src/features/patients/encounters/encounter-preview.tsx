import { useState } from 'react'
import { Button } from '@heroui/react'
import { FileText, Printer } from 'lucide-react'
import { FormModal } from '@/app/components/administration/admin-ui'
import { translate as t } from '@/i18n'
import { printReportPdf } from '@/features/reports/download-report-pdf'
import { useReadingService, type DeviceReading } from '@/services/reading-services/reading-services'
import { useAuthStore } from '@/stores/auth-store'
import { canReadInteractiveReport } from '../patient-permissions'
import {
  soapSections,
  type RpmNoteDetail,
  type SoapSection,
} from '@/services/reading-services/rpm-note-service'
import type { PatientRecord } from '@/services/patient-services/patient-services'
import {
  encounterNoteBlocks,
  encounterNoteMetadata,
  encounterSignature,
  sectionTitles,
  structuredEncounterDetails,
} from './encounter-document'
import { resolveAttachedReadings } from './encounter-attached-readings'
import { createEncounterPdf } from './encounter-pdf'
import { AttachedReadings } from './encounter-objective'

export function StructuredNoteDetails({
  note,
  section,
}: {
  note: RpmNoteDetail
  section?: SoapSection
}) {
  return structuredEncounterDetails(note)
    .filter((entry) => !section || entry.section === section)
    .map(({ label, lines }) => (
      <div key={label}>
        <h4 className="text-sm font-semibold">{label}</h4>
        <ul className="list-disc ps-5 text-sm">
          {lines.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ul>
      </div>
    ))
}

export function EncounterPreview({
  patient,
  note,
  provider,
  sections,
  signing,
  error,
  pending,
  onClose,
  onSign,
}: {
  patient: PatientRecord
  note: RpmNoteDetail
  provider: string
  sections: Record<SoapSection, string>
  signing: boolean
  error?: string
  pending: boolean
  onClose: () => void
  onSign: () => void
}) {
  const [printing, setPrinting] = useState(false)
  const readingsService = useReadingService()

  async function print() {
    setPrinting(true)
    try {
      await printReportPdf(async (logo) => {
        let readings: DeviceReading[] = []
        const { user, accessToken } = useAuthStore.getState().auth
        if (note.readings?.length && accessToken && canReadInteractiveReport(user)) {
          try {
            readings = await resolveAttachedReadings(note.readings, (page) =>
              readingsService.getReadingsByPatient({
                patientId: note.patientId,
                page,
                pageSize: 200,
              }),
            )
          } catch {
            // The PDF still includes inline measurements and marks unresolved values.
          }
        }
        return createEncounterPdf(patient, note, provider, sections, readings, logo)
      })
    } finally {
      setPrinting(false)
    }
  }
  return (
    <FormModal
      open
      title={signing ? 'Review and sign' : 'Preview note'}
      dialogClassName="encounter-dialog encounter-dialog--preview"
      pending={pending}
      onClose={onClose}
      cancelLabel="Close"
      headerIcon={<FileText size={20} />}
      footer={
        signing ? (
          <Button variant="primary" isPending={pending} onPress={onSign}>
            {t('Confirm electronic signature')}
          </Button>
        ) : (
          <Button variant="outline" isPending={printing} onPress={() => void print()}>
            <Printer size={16} />
            {t('Print note')}
          </Button>
        )
      }
    >
      {signing && (
        <p className="rounded-lg border border-border bg-surface-muted p-3 text-sm">
          {t('Review the saved note below before applying your electronic signature.')}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {t(error)}
        </p>
      )}
      <article className="space-y-4">
        <header>
          <h2 className="text-xl font-semibold">{t('RPM clinical note')}</h2>
          <p className="text-sm text-muted">{t('Remote Patient Monitoring')}</p>
        </header>
        <dl className="encounter-dialog-summary grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
          {encounterNoteMetadata(patient, note, provider).map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="font-medium wrap-anywhere">{value}</dd>
            </div>
          ))}
        </dl>
        {soapSections.map((section) => {
          const blocks = encounterNoteBlocks(section, sections[section])
          return (
            <section key={section} className="space-y-3 border-t border-border pt-2">
              <h3 className="flex items-center gap-2 font-semibold">
                <span
                  className={`encounter-letter encounter-letter--${section}`}
                  aria-hidden="true"
                >
                  {section.charAt(0).toUpperCase()}
                </span>
                {t(sectionTitles[section])}
              </h3>
              {blocks.length ? (
                blocks.map(({ title, text }, index) => (
                  <div key={title ?? index}>
                    {title && <h4 className="text-sm font-semibold">{title}</h4>}
                    <p className="text-sm wrap-anywhere whitespace-pre-wrap">{text}</p>
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted">—</p>
              )}
              {section === 'objective' && !!note.readings?.length && (
                <AttachedReadings rows={note.readings} />
              )}
              <StructuredNoteDetails note={note} section={section} />
            </section>
          )
        })}
        <section className="border-t border-border pt-2">
          <h3 className="font-semibold">{t('Signature')}</h3>
          <p className="text-sm">{encounterSignature(note)}</p>
        </section>
      </article>
    </FormModal>
  )
}
