import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@heroui/react'
import { Sparkles } from 'lucide-react'
import { useAppTranslation, translate as t } from '@/i18n'
import { useReadingService } from '@/services/reading-services/reading-services'
import type { RpmNoteDetail } from '@/services/reading-services/rpm-note-service'
import { useAuthStore } from '@/stores/auth-store'
import { canReadInteractiveReport, patientPermissions } from '../patient-permissions'
import { prepareReportAiReadings } from '../report-ai-readings'
import type { PatientReadingGroup } from '../patient-rpm-pdf'
import {
  assessmentAiInputSchema,
  assessmentAiOutputSchema,
  assessmentDiagnosisCodeSchema,
  planAiInputSchema,
  planAiOutputSchema,
  reportAiSummaryPath,
  type AssessmentAiOutput,
  type PlanAiOutput,
} from '../report-ai-summary-contract'
import { readingId, resolveAttachedReadings } from './encounter-attached-readings'

type DraftFields =
  | { kind: 'assessment'; onGenerated: (draft: AssessmentAiOutput) => void }
  | { kind: 'plan'; onGenerated: (draft: PlanAiOutput) => void }

export function EncounterDraftAi({
  note,
  codes,
  ...draftFields
}: DraftFields & {
  note: RpmNoteDetail
  codes: string[]
}) {
  const { kind } = draftFields
  const { i18n } = useAppTranslation()
  const allowed = useAuthStore(
    ({ auth }) => canReadInteractiveReport(auth.user) && patientPermissions(auth.user).update,
  )
  const service = useReadingService()
  const [status, setStatus] = useState<'idle' | 'generating' | 'ready' | 'error'>('idle')
  const [error, setError] = useState('')
  const running = useRef<AbortController | null>(null)
  const attachments = note.readings ?? []
  const diagnosisCodes = [
    ...new Set(
      [...codes, ...(note.diagnoses ?? []).map((row) => row.code ?? row.icd10Code)]
        .filter((code): code is string => typeof code === 'string')
        .map((code) => code.trim().toUpperCase()),
    ),
  ].filter((code) => assessmentDiagnosisCodeSchema.safeParse(code).success)
  const context = JSON.stringify([note.id, kind, diagnosisCodes, attachments.map(readingId)])
  const latest = useRef({ context, draftFields })
  useLayoutEffect(() => {
    latest.current = { context, draftFields }
  }, [context, draftFields])
  useEffect(() => () => running.current?.abort(), [])

  async function generate() {
    const token = useAuthStore.getState().auth.accessToken
    if (running.current || !allowed || !token || !diagnosisCodes.length || !attachments.length)
      return
    const controller = new AbortController()
    running.current = controller
    setStatus('generating')
    setError('')
    try {
      const readings = await resolveAttachedReadings(attachments, (page) =>
        service.getReadingsByPatient(
          { patientId: note.patientId, page, pageSize: 200 },
          controller.signal,
        ),
      )
      const groups = new Map<string, PatientReadingGroup>()
      for (const reading of readings) {
        const group = groups.get(reading.readingType) ?? { type: reading.readingType, readings: [] }
        group.readings.push(reading)
        groups.set(group.type, group)
      }
      const language = i18n.resolvedLanguage === 'es' ? 'es' : 'en'
      const summary = prepareReportAiReadings([...groups.values()], language, null)
      if (!summary) throw new Error('The attached readings have no supported measurements.')
      const inputSchema = kind === 'assessment' ? assessmentAiInputSchema : planAiInputSchema
      const input = inputSchema.safeParse({
        ...summary.input,
        kind,
        diagnosisCodes,
      })
      if (!input.success)
        throw new Error('The attached readings or diagnosis selection could not be prepared.')
      const current = useAuthStore.getState().auth
      if (controller.signal.aborted) return
      if (
        current.accessToken !== token ||
        !canReadInteractiveReport(current.user) ||
        !patientPermissions(current.user).update
      )
        throw new Error('Your session changed. Try again.')
      if (latest.current.context !== context)
        throw new Error('The attached readings or diagnoses changed. Generate a new draft.')
      const response = await fetch(reportAiSummaryPath, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(input.data),
        signal: controller.signal,
      })
      if (response.status === 503) throw new Error('The AI service is not configured.')
      if (response.status === 429)
        throw new Error('The AI service hit a usage limit. Try again shortly.')
      if (!response.ok) throw new Error('Unable to generate the draft. Try again.')
      const body: unknown = await response.json()
      if (controller.signal.aborted) return
      if (latest.current.context !== context || useAuthStore.getState().auth.accessToken !== token)
        throw new Error('The encounter context changed. Generate a new draft.')
      const target = latest.current.draftFields
      if (target.kind === 'assessment') {
        const draft = assessmentAiOutputSchema.safeParse(body)
        if (!draft.success) throw new Error('The AI service did not return both drafts. Try again.')
        target.onGenerated(draft.data)
      } else {
        const draft = planAiOutputSchema.safeParse(body)
        if (!draft.success)
          throw new Error('The AI service did not return all Plan fields. Try again.')
        target.onGenerated(draft.data)
      }
      setStatus('ready')
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(
          failure instanceof Error ? failure.message : 'Unable to generate drafts. Try again.',
        )
        setStatus('error')
      }
    } finally {
      running.current = null
    }
  }

  if (!allowed) return null
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        variant="outline"
        isPending={status === 'generating'}
        isDisabled={!attachments.length || !diagnosisCodes.length}
        onPress={() => void generate()}
      >
        <Sparkles size={15} />
        {t('Generate with AI')}
      </Button>
      {(!attachments.length || !diagnosisCodes.length) && (
        <span className="text-xs text-muted">
          {t('Attach readings and select an ICD-10 code to generate drafts.')}
        </span>
      )}
      {status === 'generating' && (
        <span role="status" className="text-xs text-muted">
          {t(
            kind === 'assessment'
              ? 'Generating Assessment and Treatment Plan…'
              : 'Generating Plan…',
          )}
        </span>
      )}
      {status === 'ready' && (
        <span role="status" className="text-xs text-muted">
          {t(
            kind === 'assessment'
              ? 'AI drafts added. Review both fields before saving.'
              : 'AI draft added. Review the Plan fields before saving.',
          )}
        </span>
      )}
      {status === 'error' && (
        <span role="alert" className="text-xs text-danger">
          {t(error)}
        </span>
      )}
    </div>
  )
}
