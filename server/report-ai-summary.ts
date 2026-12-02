import { z } from 'zod'
import {
  matchesReportInput,
  maxSummaryRequestBytes,
  reportAiInputSchema,
  reportAiOutputSchema,
} from '../src/features/patients/report-ai-summary-contract.js'

interface SummaryConfig {
  key?: string
  model?: string
  authBase?: string
}

const defaultAuthBase = 'https://rl9otvtzf6.execute-api.eu-north-1.amazonaws.com/api'

const instructions = [
  'Analyze, evaluate, and summarize the supplied remote patient monitoring (RPM) readings to prepare a concise, evidence-based clinical review report for a licensed physician.',
  'Assess measurement patterns, trends, consistency, variability, reporting categories, frequency of exceptions, and notable changes across the available observations.',
  'Prioritize noteworthy findings based on the magnitude of deviations, supplied reporting categories, frequency of exceptions, measurement variability, and data consistency.',
  'Distinguish isolated outliers from recurring patterns and sustained trends. Never describe a single abnormal measurement as a persistent or recurring condition.',
  'Distinguish measurements recorded on the same calendar day from measurements recorded at the exact same timepoint. Do not describe same-day measurements as simultaneous or repeated at the same timepoint unless their timestamps confirm this.',
  'When multiple measurements occur at the same timepoint, identify them as clustered or repeated measurements. Distinguish repeated measurements from changes observed across separate timepoints. Do not interpret clustered measurements as longitudinal trends.',
  'Give particular attention to extreme outliers, conflicting measurements, and substantial variations within a group. Explain these observations objectively and identify findings that may warrant clinician verification.',
  'Evaluate measurements using only the supplied structured observations and reporting categories. Do not independently establish diagnoses, causes, prognoses, treatment recommendations, individualized targets, or clinical urgency.',
  'Use supplied reporting categories exactly as provided. Categories are chart labels, not diagnoses or individualized clinical targets. Never introduce clinical thresholds or classifications that were not supplied.',
  'For measurements without an explicitly supplied reporting category or threshold, describe recorded values and ranges objectively. Do not independently classify them as normal, elevated, low, abnormal, or concerning.',
  'Provide meaningful evaluation in addition to statistics. Explain what observed patterns, exceptions, variability, and data limitations indicate based strictly on the available measurements.',
  'Present objective measurements separately from AI-generated observations. Never present interpretations as confirmed diagnoses or definitive clinical conclusions.',
  'Highlight findings that may warrant physician attention, measurement verification, or further clinical evaluation without independently determining their clinical significance or urgency.',
  'Use only the supplied structured observations. Never invent missing values, infer patient characteristics, or introduce unsupported clinical conclusions.',
  'Describe measured ranges, averages, distributions, counts, trends, and exceptions accurately. Statistics and counts cover all usable readings; supplied points may represent only a subset. Never imply that a subset represents the complete dataset.',
  'Acknowledge important missing, unusable, or insufficient readings. When observations are insufficient to establish a pattern or trend, explicitly state this limitation.',
  'Return exactly one device entry for each supplied group, using its zero-based group index in the required structured output field. Event indices must come from that group’s supplied points.',
  'Use at most three noteworthy events per group, prioritizing the most significant observations. Include the measured value and unit in every event description.',
  'Make every event description independently understandable. Do not refer to other report sections, fields, or phrases such as "see above" or "see measured observations".',
  'Do not guess or mention actual dates, timestamps, relative days, point indices, patient identities, device identifiers, or device brands in generated prose. The application supplies event dates and device metadata separately. Required structured index fields must still be populated correctly.',
  'Every generated prose field must contain complete, grammatically correct sentences. Never produce unfinished sentences, dangling phrases, incomplete words, or abruptly terminated descriptions.',
  'Use concise, clear, professional language. Prioritize clinically noteworthy information over lengthy explanations. Never sacrifice factual accuracy or sentence completeness to include additional observations.',
  'Use one consistent language throughout all generated prose: Spanish if language is es and English otherwise. Never mix languages or introduce unrelated characters.',
  'Units: systolic/diastolic mmHg, pulse bpm, glucose mg/dL, spo2 %, weightKg kg, celsius °C.',
  'Prepare the report to support physician review and approval. All AI-generated observations and interpretations must remain subject to verification and final approval by the licensed physician.',
].join(' ')

const providerResponse = z.object({
  status: z.literal('completed'),
  output: z.array(
    z.object({
      content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
    }),
  ),
})

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

async function readInput(request: Request) {
  if (Number(request.headers.get('content-length')) > maxSummaryRequestBytes) return null
  const reader = request.body?.getReader()
  if (!reader) return null

  const decoder = new TextDecoder()
  let bytes = 0
  let body = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > maxSummaryRequestBytes) {
        await reader.cancel()
        return null
      }
      body += decoder.decode(value, { stream: true })
    }
    const result = reportAiInputSchema.safeParse(JSON.parse(body + decoder.decode()))
    return result.success ? result.data : null
  } catch {
    return null
  } finally {
    reader.releaseLock()
  }
}

export async function handleReportAiSummary(request: Request, config: SummaryConfig) {
  if (request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { Allow: 'POST' } })
  }
  const authorization = request.headers.get('authorization')
  if (!authorization?.startsWith('Bearer ')) return json({ error: 'unauthorized' }, 401)
  if (!config.key?.trim()) return json({ error: 'unconfigured' }, 503)

  const input = await readInput(request)
  if (!input) return json({ error: 'invalid_readings' }, 400)

  try {
    const authBase = (config.authBase || defaultAuthBase).replace(/\/+$/, '')
    const session = await fetch(`${authBase}/auth/me`, {
      headers: { Authorization: authorization },
      redirect: 'error',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(8_000)]),
    })
    if (session.status === 401 || session.status === 403) {
      return json({ error: 'unauthorized' }, session.status)
    }
    if (!session.ok) return json({ error: 'auth_unavailable' }, 502)
    const identity = z
      .object({ user: z.object({ id: z.string().min(1) }) })
      .safeParse(await session.json())
    if (!identity.success) return json({ error: 'unauthorized' }, 401)

    const provider = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.key.trim()}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(40_000)]),
      body: JSON.stringify({
        model: config.model?.trim() || 'gpt-5-mini',
        store: false,
        instructions,
        input: JSON.stringify(input),
        max_output_tokens: 4800,
        text: {
          format: {
            type: 'json_schema',
            name: 'rpm_reading_summary',
            strict: true,
            schema: z.toJSONSchema(reportAiOutputSchema, { io: 'input', target: 'openapi-3.0' }),
          },
        },
      }),
    })
    if (!provider.ok) {
      if (provider.status === 429) {
        const details: unknown = await provider.json().catch(() => null)
        const failure = z.object({ error: z.object({ code: z.string() }) }).safeParse(details)
        if (failure.success && failure.data.error.code === 'credit_balance_exhausted') {
          return json({ error: 'credit_balance_exhausted' }, 429)
        }
      }
      return json({ error: 'summary_unavailable' }, 502)
    }
    const response = providerResponse.safeParse(await provider.json())
    if (!response.success) return json({ error: 'summary_unavailable' }, 502)
    const outputText = response.data.output
      .flatMap(({ content }) => content ?? [])
      .filter(({ type }) => type === 'output_text')
      .map(({ text }) => text ?? '')
      .join('')
    const output = reportAiOutputSchema.safeParse(JSON.parse(outputText))
    if (!output.success || !matchesReportInput(output.data, input)) {
      return json({ error: 'summary_unavailable' }, 502)
    }
    return json(output.data)
  } catch {
    return json({ error: 'summary_unavailable' }, 502)
  }
}
