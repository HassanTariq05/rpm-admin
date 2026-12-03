import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Button,
  Calendar,
  DateField,
  DatePicker,
  Input,
  Label,
  TextArea,
  TextField,
} from '@heroui/react'
import { parseDate } from '@internationalized/date'
import { useQuery } from '@tanstack/react-query'
import { CalendarDays, ChevronDown, Mic, Square, X } from 'lucide-react'
import { translate as t } from '@/i18n'
import type { PatientRecord } from '@/services/patient-services/patient-services'
import type { InputSource, RpmNoteDetail } from '@/services/reading-services/rpm-note-service'
import { EncounterDraftAi } from './encounter-draft-ai'
import { useEncounters } from './use-encounters'
import {
  assessmentKeys,
  diagnosisCodeFromLine,
  primaryFlag,
  planKeys,
  readSectionFields,
  writeSectionFields,
} from './encounter-document'

export type SectionChange = (content: string, source?: InputSource) => void

export function EncounterDateField({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (date: string) => void
}) {
  return (
    <DatePicker
      className="min-w-0"
      value={value ? parseDate(value) : null}
      onChange={(date) => onChange(date?.toString() ?? '')}
    >
      <Label className="text-xs font-semibold">{t(label)}</Label>
      <DateField.Group className="w-full">
        <DateField.Input>{(segment) => <DateField.Segment segment={segment} />}</DateField.Input>
        <DateField.Suffix>
          <DatePicker.Trigger aria-label={t(label)}>
            <CalendarDays size={15} className="admin-icon-blue" />
          </DatePicker.Trigger>
        </DateField.Suffix>
      </DateField.Group>
      <DatePicker.Popover>
        <Calendar aria-label={t(label)}>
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
      </DatePicker.Popover>
    </DatePicker>
  )
}

type LocalSpeech = {
  processLocally: boolean
  lang: string
  continuous: boolean
  start: () => void
  stop: () => void
  abort: () => void
  onend: (() => void) | null
  onerror: (() => void) | null
  onresult:
    | ((event: {
        resultIndex: number
        results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>
      }) => void)
    | null
}
type LocalSpeechConstructor = {
  new (): LocalSpeech
  available?: (options: { langs: string[]; processLocally: true }) => Promise<string>
  install?: (options: { langs: string[]; processLocally: true }) => Promise<boolean>
}

function Dictation({ onText }: { onText: (text: string) => void }) {
  const [status, setStatus] = useState<
    'idle' | 'checking' | 'recording' | 'processing' | 'pack' | 'installing' | 'error'
  >('idle')
  const append = useRef(onText)
  useLayoutEffect(() => {
    append.current = onText
  }, [onText])
  const recognition = useRef<LocalSpeech | null>(null)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      if (recognition.current) {
        recognition.current.onend = null
        recognition.current.onerror = null
        recognition.current.onresult = null
        recognition.current.abort()
      }
    }
  }, [])

  const speech = (window as Window & { SpeechRecognition?: LocalSpeechConstructor })
    .SpeechRecognition
  if (!speech?.available)
    return (
      <Button
        isIconOnly
        isDisabled
        size="sm"
        variant="ghost"
        aria-label={t('On-device dictation unavailable in this browser.')}
        className="encounter-dictate"
      >
        <Mic size={15} aria-hidden="true" />
      </Button>
    )

  const lang = document.documentElement.lang.startsWith('es') ? 'es-ES' : 'en-US'
  const localOptions = { langs: [lang], processLocally: true as const }

  async function start() {
    if (!speech?.available) return
    setStatus('checking')
    try {
      const availability = await speech.available(localOptions)
      if (!mounted.current) return
      if (availability === 'downloadable' && speech.install) {
        setStatus('pack')
        return
      }
      if (availability !== 'available') throw new Error('Local speech recognition unavailable')
      const session = new speech()
      session.processLocally = true
      session.lang = lang
      session.continuous = true
      session.onresult = ({ resultIndex, results }) => {
        const lines = Array.from(results)
          .slice(resultIndex)
          .flatMap((result) => (result.isFinal ? [result[0].transcript.trim()] : []))
        const text = lines.filter(Boolean).join(' ')
        if (text) append.current(text)
      }
      session.onerror = () => setStatus('error')
      session.onend = () => {
        recognition.current = null
        setStatus((current) => (current === 'error' ? current : 'idle'))
      }
      recognition.current = session
      setStatus('recording')
      session.start()
    } catch {
      recognition.current = null
      if (mounted.current) setStatus('error')
    }
  }

  async function installPack() {
    if (!speech?.install) return
    setStatus('installing')
    try {
      const installed = await speech.install(localOptions)
      if (mounted.current) setStatus(installed ? 'idle' : 'error')
    } catch {
      if (mounted.current) setStatus('error')
    }
  }

  const processing = status === 'processing'
  const recording = status === 'recording'
  const actionLabel = t(recording ? 'Stop dictation' : 'Dictate')
  return (
    <>
      <Button
        isIconOnly
        size="sm"
        variant={recording ? 'danger-soft' : 'ghost'}
        className="encounter-dictate"
        aria-label={actionLabel}
        isDisabled={status === 'installing' || status === 'pack'}
        isPending={status === 'checking' || processing}
        onPress={() => {
          if (status !== 'recording') return void start()
          setStatus('processing')
          recognition.current?.stop()
        }}
      >
        {recording ? <Square size={14} aria-hidden="true" /> : <Mic size={15} aria-hidden="true" />}
      </Button>
      {status === 'recording' && (
        <span role="status" className="sr-only">
          {t('Recording on this device…')}
        </span>
      )}
      {status === 'processing' && (
        <span role="status" className="sr-only">
          {t('Processing dictation…')}
        </span>
      )}
      {(status === 'pack' || status === 'installing') && (
        <Button
          size="sm"
          variant="outline"
          className="encounter-dictation-message"
          isPending={status === 'installing'}
          onPress={() => void installPack()}
        >
          {t('Install on-device language pack')}
        </Button>
      )}
      {status === 'error' && (
        <span role="alert" className="encounter-dictation-message text-xs text-danger">
          {t('Dictation needs a local language pack and microphone access.')}
        </span>
      )}
    </>
  )
}

export function NoteText({
  label,
  value,
  onChange,
  placeholder,
  dictation,
}: {
  label: string
  value: string
  onChange: SectionChange
  placeholder?: string
  dictation?: boolean
}) {
  const currentText = useRef(value)
  useLayoutEffect(() => {
    currentText.current = value
  }, [value])

  function update(text: string, source?: InputSource) {
    currentText.current = text
    onChange(text, source)
  }
  return (
    <TextField value={value} onChange={update} fullWidth>
      <div className="encounter-note-heading">
        <Label className="min-w-0 text-sm font-semibold">{t(label)}</Label>
        {dictation && (
          <Dictation
            onText={(text) => {
              const existing = currentText.current
              const separator = existing && !/\s$/.test(existing) ? ' ' : ''
              update(existing + separator + text, 'DICTATION')
            }}
          />
        )}
      </div>
      <TextArea rows={4} placeholder={placeholder && t(placeholder)} />
    </TextField>
  )
}

function DiagnosisResults({
  patient,
  query,
  page,
  onSelect,
  selected,
}: {
  patient: PatientRecord
  query: string
  page: number
  onSelect: (code: string, description: string) => void
  selected: string[]
}) {
  const { service, key, allowed } = useEncounters(patient)
  const result = useQuery({
    queryKey: [...key, 'icd10', query, page],
    enabled: allowed,
    queryFn: ({ signal }) => service.searchDiagnoses(query, page, signal),
    retry: false,
  })
  if (result.isPending)
    return (
      <p role="status" className="text-sm text-muted">
        {t('Searching ICD-10…')}
      </p>
    )
  if (result.isError)
    return (
      <Button size="sm" variant="outline" onPress={() => void result.refetch()}>
        {t('Retry ICD-10 search')}
      </Button>
    )
  return (
    <ul className="max-h-48 space-y-1 overflow-y-auto">
      {!result.data.codes.length && (
        <li className="text-sm text-muted">{t('No diagnoses found.')}</li>
      )}
      {result.data.codes.map(({ code, description }) => (
        <li key={code}>
          <Button
            className="h-auto w-full justify-start py-2 text-start whitespace-normal"
            size="sm"
            variant="ghost"
            isDisabled={selected.includes(code)}
            onPress={() => onSelect(code, description)}
          >
            <b className="shrink-0 text-accent">{code}</b> {description}
          </Button>
        </li>
      ))}
      {page * 12 < result.data.total && (
        <li className="text-xs text-muted">
          {t('Refine your search to see more specific diagnoses.')}
        </li>
      )}
    </ul>
  )
}

export function AssessmentFields({
  patient,
  note,
  value,
  onChange,
}: {
  patient: PatientRecord
  note: RpmNoteDetail
  value: string
  onChange: SectionChange
}) {
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const { narrative, fields } = readSectionFields(value, assessmentKeys)
  const diagnoses = (fields.Diagnoses ?? '').split('\n').filter(Boolean)
  const codes = diagnoses.map(diagnosisCodeFromLine)
  const update = (lines: string[]) =>
    onChange(writeSectionFields(narrative, { ...fields, Diagnoses: lines.join('\n') }))
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [search])
  return (
    <div className="space-y-4">
      <EncounterDraftAi
        kind="assessment"
        note={note}
        codes={codes}
        onGenerated={(draft) => {
          onChange(
            writeSectionFields([narrative, draft.assessment].filter(Boolean).join('\n\n'), {
              ...fields,
              'Treatment plan': [fields['Treatment plan'], draft.treatmentPlan]
                .filter(Boolean)
                .join('\n\n'),
            }),
            'AI',
          )
        }}
      />
      <NoteText
        label="Assessment"
        value={narrative}
        onChange={(text, source) => onChange(writeSectionFields(text, fields), source)}
        dictation
        placeholder="Clinical assessment"
      />
      <div className="space-y-2">
        <TextField value={search} onChange={setSearch} fullWidth>
          <Label className="text-sm font-semibold">{t('ICD-10-CM diagnoses')}</Label>
          <Input placeholder={t('Search by code or description')} />
        </TextField>
        {query.length >= 2 && query === search.trim() && (
          <DiagnosisResults
            patient={patient}
            query={query}
            page={1}
            selected={codes}
            onSelect={(code, description) => {
              update([
                ...diagnoses,
                (diagnoses.length ? '' : primaryFlag) +
                  code +
                  ' · ' +
                  description.replace(/\s+/g, ' '),
              ])
              setSearch('')
            }}
          />
        )}
        <ul className="space-y-1">
          {diagnoses.map((line, index) => (
            <li
              key={codes[index]}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-2 py-1.5"
            >
              <span className="min-w-40 flex-1 text-sm break-words">
                {line.replace(primaryFlag, '')}
              </span>
              {line.startsWith(primaryFlag) ? (
                <span className="rounded-full bg-accent/10 px-2 text-xs text-accent">
                  {t('Primary')}
                </span>
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  onPress={() =>
                    update(
                      diagnoses.map(
                        (item, position) =>
                          (position === index ? primaryFlag : '') + item.replace(primaryFlag, ''),
                      ),
                    )
                  }
                >
                  {t('Make primary')}
                </Button>
              )}
              <Button
                isIconOnly
                aria-label={t('Remove diagnosis') + ' ' + codes[index]}
                size="sm"
                variant="ghost"
                onPress={() => {
                  const remaining = diagnoses.filter((_, position) => position !== index)
                  if (line.startsWith(primaryFlag) && remaining[0])
                    remaining[0] = primaryFlag + remaining[0]
                  update(remaining)
                }}
              >
                <X size={14} />
              </Button>
            </li>
          ))}
        </ul>
      </div>
      <NoteText
        label="Treatment plan"
        value={fields['Treatment plan'] ?? ''}
        placeholder="Document the provider’s treatment plan"
        dictation
        onChange={(text, source) =>
          onChange(writeSectionFields(narrative, { ...fields, 'Treatment plan': text }), source)
        }
      />
    </div>
  )
}

const planTextFields = [
  { key: 'Follow-up instructions', placeholder: 'Describe what to review at follow-up' },
  { key: 'Recommended actions', placeholder: 'Record actions for the care team' },
  { key: 'Patient instructions', placeholder: 'Write instructions for the patient' },
] as const

function appendBullets(existing: string | undefined, bullets: string[]) {
  const lines = bullets.map(
    (item) => `• ${item.replace(/^(?:[•*-]|\d+[.)])\s+/, '').replace(/\s+/g, ' ')}`,
  )
  return [existing?.trimEnd(), ...lines].filter(Boolean).join('\n')
}

export function PlanFields({
  note,
  codes,
  value,
  onChange,
}: {
  note: RpmNoteDetail
  codes: string[]
  value: string
  onChange: SectionChange
}) {
  const { narrative, fields } = readSectionFields(value, planKeys)
  const update = (key: string, text: string, source?: InputSource) =>
    onChange(writeSectionFields(narrative, { ...fields, [key]: text }), source)
  return (
    <div className="space-y-4">
      <EncounterDraftAi
        kind="plan"
        note={note}
        codes={codes}
        onGenerated={(draft) => {
          onChange(
            writeSectionFields(appendBullets(narrative, draft.plan), {
              ...fields,
              'Follow-up instructions': appendBullets(
                fields['Follow-up instructions'],
                draft.followUpInstructions,
              ),
              'Recommended actions': appendBullets(
                fields['Recommended actions'],
                draft.recommendedActions,
              ),
              'Patient instructions': appendBullets(
                fields['Patient instructions'],
                draft.patientInstructions,
              ),
            }),
            'AI',
          )
        }}
      />
      <NoteText
        label="Plan"
        value={narrative}
        placeholder="Document monitoring and follow-up decisions"
        dictation
        onChange={(text, source) => onChange(writeSectionFields(text, fields), source)}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <EncounterDateField
          label="Follow-up date"
          value={fields['Follow-up date'] ?? ''}
          onChange={(date) => update('Follow-up date', date)}
        />
        <TextField
          value={fields['Follow-up interval'] ?? ''}
          onChange={(text) => update('Follow-up interval', text)}
        >
          <Label className="text-xs font-semibold">{t('Follow-up interval')}</Label>
          <Input placeholder={t('e.g. In two weeks')} />
        </TextField>
      </div>
      {fields['Encounter time'] && (
        <p className="text-sm whitespace-pre-wrap">
          {t('Encounter time')} · {fields['Encounter time']}
        </p>
      )}
      {planTextFields.map(({ key, placeholder }) => (
        <NoteText
          key={key}
          label={key}
          placeholder={placeholder}
          value={fields[key] ?? ''}
          dictation
          onChange={(text, source) => update(key, text, source)}
        />
      ))}
    </div>
  )
}

export function SectionChevron() {
  return (
    <ChevronDown
      size={17}
      aria-hidden="true"
      className="ms-auto text-muted group-open:rotate-180"
    />
  )
}
