import { useRef, useState } from 'react'
import { ReceiptText } from 'lucide-react'
import { Tooltip } from '@heroui/react'
import { BillingSelect } from '@/features/billing/billing-ui'
import { billingDate, billingStatusLabels } from '@/features/billing/billing-format'
import { useBillingQuery } from '@/hooks/use-billing'
import { translate as t } from '@/i18n'

const tones = {
  ELIGIBLE: 'border-green-500/50 bg-green-500/15 text-green-700 dark:text-green-400',
  INELIGIBLE: 'border-red-500/50 bg-red-500/15 text-red-700 dark:text-red-400',
  PENDING_REVIEW: 'border-yellow-500/50 bg-yellow-500/15 text-yellow-800 dark:text-yellow-300',
  INCOMPLETE_DATA: 'border-yellow-500/50 bg-yellow-500/15 text-yellow-800 dark:text-yellow-300',
}

export function ReportCptCodes({
  patientId,
  organisationId,
}: {
  patientId: string
  organisationId?: string
}) {
  const section = useRef<HTMLElement>(null)
  const [selected, setSelected] = useState('')
  const scope = { patientId, organisationId }
  const catalog = useBillingQuery(['cpt'], (service, signal) => service.listCpt(signal))
  const periods = useBillingQuery(['periods', scope], (service, signal) =>
    service.listPeriods(scope, signal),
  )
  const sorted = [...(periods.data ?? [])].sort((a, b) => b.startDate.localeCompare(a.startDate))
  const period = sorted.find((item) => item.id === selected) ?? sorted[0]
  const filters = {
    billingPeriodId: period?.id,
    organisationId: period?.organisationId ?? organisationId,
  }
  const results = useBillingQuery(
    ['eligibility', patientId, filters],
    (service, signal) => service.listEligibility(patientId, filters, signal),
    !!period,
  )
  const byCode = new Map(results.data?.map((item) => [item.cptCode, item]))
  const loading = catalog.isLoading || periods.isLoading || results.isLoading
  const failed = catalog.isError || periods.isError || results.isError

  return (
    <section ref={section} aria-label="CPT codes" className="min-w-0 space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
        <h4 className="flex items-center gap-1 text-xs font-semibold">
          <ReceiptText
            size={14}
            aria-hidden="true"
            className="text-amber-600 dark:text-amber-400"
          />
          {t('CPT codes')}
        </h4>
        {period && (
          <BillingSelect
            label="Billing period"
            textTrigger
            hideLabel
            value={period.id}
            onChange={setSelected}
            options={sorted.map((item) => ({
              id: item.id,
              label:
                billingDate(item.startDate) +
                ' – ' +
                billingDate(item.endDate) +
                ' (' +
                t(item.status === 'open' ? 'Open' : 'Closed') +
                ')',
            }))}
          />
        )}
      </div>
      {failed ? (
        <p role="alert">Unable to load CPT eligibility.</p>
      ) : loading ? (
        <div
          aria-label="Loading CPT eligibility"
          className="h-6 w-40 animate-pulse rounded bg-surface-muted border border-border"
        />
      ) : (
        <div className="flex flex-wrap gap-1">
          {!catalog.data?.length && (
            <span className="text-sm text-muted">No CPT codes available.</span>
          )}
          {catalog.data?.map((item) => {
            const result = byCode.get(item.code)
            const status = result
              ? t(billingStatusLabels[result.status])
              : period
                ? 'No eligibility record'
                : 'No billing period'
            return (
              <Tooltip key={item.code} delay={100}>
                <Tooltip.Trigger
                  aria-label={item.code + ' · ' + status}
                  className={
                    'rounded-full border px-1.5 py-px text-[11px] leading-4 font-semibold ' +
                    (result
                      ? tones[result.status]
                      : 'border-gray-500/50 bg-gray-500/15 text-gray-600 dark:text-gray-300')
                  }
                >
                  {item.code}
                </Tooltip.Trigger>

                <Tooltip.Content
                  UNSTABLE_portalContainer={
                    section.current?.closest('[role="dialog"], dialog') ?? undefined
                  }
                  className="!w-max !max-w-80 !whitespace-normal !break-normal text-sm"
                >
                  <div className="space-y-1 [overflow-wrap:normal] [word-break:normal]">
                    {result?.reason && (
                      <p>
                        <b>{t('Reason')}</b> · {result.reason}
                      </p>
                    )}

                    {!!result?.missingRequirements?.length && (
                      <ul className="list-disc pl-4">
                        {result.missingRequirements.map((requirement) => (
                          <li key={requirement}>{requirement}</li>
                        ))}
                      </ul>
                    )}

                    <div>{item.description}</div>
                  </div>
                </Tooltip.Content>
              </Tooltip>
            )
          })}
        </div>
      )}
    </section>
  )
}
