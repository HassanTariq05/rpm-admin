import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import { translate as t, useAppTranslation } from '@/i18n'
import './encounters.css'

export function EncounterPageLayout({ children }: { children: ReactNode }) {
  useAppTranslation()
  return (
    <div className="admin-page encounter-page space-y-3">
      <Link
        to="/patients"
        className="flex w-fit items-center gap-2 text-sm text-muted hover:underline"
      >
        <ArrowLeft size={15} />
        {t('Patients')}
      </Link>
      {children}
    </div>
  )
}

export function EncounterLoading({ detail = false }: { detail?: boolean }) {
  useAppTranslation()
  return (
    <div role="status" aria-label={t('Loading encounters…')}>
      <div className="space-y-3" aria-hidden="true">
        {detail && <div className="h-8 w-32 rounded-lg encounter-skeleton-block" />}
        <div className="encounter-list-header">
          <div className="encounter-list-identity">
            <span className="encounter-list-emblem" />
            <div className="space-y-2">
              <div className="h-6 w-40 max-w-[42vw] rounded encounter-skeleton-block" />
              <div className="h-3 w-28 rounded encounter-skeleton-block" />
            </div>
          </div>
        </div>
        <div className="encounter-card divide-y divide-border">
          {Array.from({ length: 3 }, (_, index) => (
            <div key={index} className="flex items-center gap-3 py-4">
              <div className="size-8 shrink-0 rounded-lg encounter-skeleton-block" />
              <div className="h-4 w-40 rounded encounter-skeleton-block" />
              <div className="ms-auto h-5 w-16 shrink-0 rounded-full encounter-skeleton-block" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
