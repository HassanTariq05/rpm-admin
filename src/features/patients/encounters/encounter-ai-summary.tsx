import { Button } from '@heroui/react'
import { translate as t } from '@/i18n'
import type { ReadingSummary } from '../report-ai-readings'

export function ReadingSummaryDraft({
  summary,
  label,
  onAccept,
  onDismiss,
}: {
  summary: ReadingSummary[]
  label: string
  onAccept: (text: string) => void
  onDismiss: () => void
}) {
  return (
    <div className="space-y-2 rounded-lg border border-border bg-surface-muted p-3 text-sm">
      <h4 className="font-semibold text-accent">{t('AI-generated draft · Review before using')}</h4>
      {summary.map(({ title, lines }, index) => (
        <div key={index}>
          <b>{title}</b>
          <ul>
            {lines.map((line, position) => (
              <li key={position}>{line}</li>
            ))}
          </ul>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="primary"
          onPress={() => {
            onAccept(summary.map(({ title, lines }) => [title, ...lines].join('\n')).join('\n\n'))
            onDismiss()
          }}
        >
          {t(label)}
        </Button>
        <Button size="sm" variant="ghost" onPress={onDismiss}>
          {t('Dismiss')}
        </Button>
      </div>
    </div>
  )
}
