import { useEffect, useRef, useState } from 'react'
import { Button, ListBox, Popover, SearchField } from '@heroui/react'
import { ChevronDown, Tags } from 'lucide-react'
import {
  useIcd10CatalogPages,
  useSavePatientIcd10,
  type PatientIcd10Change,
  type usePatientIcd10,
} from '@/hooks/use-patient-icd10'
import { translate as t, useAppTranslation } from '@/i18n'
import { PatientIcd10Pills, PatientIcd10Tags } from './patient-icd10-tags'

export function ReportIcd10Picker({
  patientId,
  query,
}: {
  patientId: string
  query: ReturnType<typeof usePatientIcd10>
}) {
  useAppTranslation()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState(false)
  const save = useSavePatientIcd10('update')
  const saving = useRef(false)

  async function update(changes: PatientIcd10Change[]) {
    if (saving.current || !changes.length) return
    saving.current = true
    setError(false)
    try {
      await save.mutateAsync({ patientId, changes, onApplied: () => {} })
    } catch {
      setError(true)
    } finally {
      saving.current = false
    }
  }

  if (!query.data || query.isError) return <PatientIcd10Tags query={query} />

  return (
    <section aria-label={t('ICD-10')} className="min-w-0 space-y-2">
      <h4 className="flex items-center gap-2 text-xs font-semibold text-foreground">
        <Tags size={16} className="admin-icon-violet" aria-hidden="true" />
        {t('ICD-10')}
      </h4>
      <Popover isOpen={open} onOpenChange={setOpen}>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={t('Edit ICD-10 codes')}
          className="h-auto min-h-9 w-full min-w-0 justify-between gap-2 px-0 py-1 whitespace-normal"
        >
          {query.data.length ? (
            <PatientIcd10Pills codes={query.data} />
          ) : (
            <span className="text-muted">{t('Choose ICD-10 codes')}</span>
          )}
          <ChevronDown size={15} className="shrink-0 text-muted" aria-hidden="true" />
        </Button>
        <Popover.Content
          placement="bottom start"
          className="flex w-96 max-w-[calc(100vw-24px)] flex-col overflow-hidden"
        >
          <Popover.Dialog
            aria-label={t('Edit ICD-10 codes')}
            className="flex min-h-0 flex-col gap-2 overflow-y-auto overscroll-contain p-3"
          >
            <ReportIcd10Options
              selected={query.data.map(({ code }) => code)}
              busy={save.isPending}
              onChange={(changes) => void update(changes)}
            />
          </Popover.Dialog>
        </Popover.Content>
      </Popover>
      {save.isPending && (
        <p role="status" className="text-xs text-muted">
          {t('Saving ICD-10 codes…')}
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-danger">
          {t('Unable to update ICD-10 codes.')}
        </p>
      )}
    </section>
  )
}

function ReportIcd10Options({
  selected,
  busy,
  onChange,
}: {
  selected: string[]
  busy: boolean
  onChange: (changes: PatientIcd10Change[]) => void
}) {
  const [search, setSearch] = useState('')
  const [catalogSearch, setCatalogSearch] = useState('')
  const q = search.trim()
  useEffect(() => {
    if (q === catalogSearch) return
    const timeout = window.setTimeout(() => setCatalogSearch(q), 250)
    return () => window.clearTimeout(timeout)
  }, [q, catalogSearch])
  const catalog = useIcd10CatalogPages(catalogSearch)
  const waiting = q !== catalogSearch || catalog.isLoading
  const codes = Array.from(
    new Map(
      catalog.data?.pages.flatMap((page) =>
        page.codes.map((entry) => [entry.code, entry] as const),
      ),
    ).values(),
  )
  const chosen = new Set(selected)

  return (
    <>
      <SearchField
        value={search}
        onChange={setSearch}
        aria-label={t('Search ICD-10 codes')}
        className="shrink-0"
      >
        <SearchField.Group>
          <SearchField.SearchIcon />
          <SearchField.Input placeholder={t('Search by code, description, or category')} />
          <SearchField.ClearButton />
        </SearchField.Group>
      </SearchField>
      {waiting ? (
        <p role="status" className="text-sm text-muted">
          {t('Loading ICD-10 codes…')}
        </p>
      ) : catalog.isError && !catalog.data ? (
        <div role="alert" className="space-y-1 text-sm text-danger">
          <p>{t('Could not load the ICD-10 catalog.')}</p>
          <Button size="sm" variant="outline" onPress={() => void catalog.refetch()}>
            {t('Try again')}
          </Button>
        </div>
      ) : codes.length ? (
        <div className="min-h-12 max-h-[min(17rem,35dvh)] overflow-y-auto overscroll-contain">
          <ListBox
            aria-label={t('ICD-10 catalog')}
            aria-busy={busy}
            items={codes}
            selectionMode="multiple"
            selectedKeys={selected}
            onSelectionChange={(keys) => {
              if (busy || keys === 'all') return
              const changes = codes.flatMap<PatientIcd10Change>((entry) => {
                if (chosen.has(entry.code) === keys.has(entry.code)) return []
                return keys.has(entry.code)
                  ? [{ type: 'add', code: entry }]
                  : [{ type: 'remove', code: entry.code }]
              })
              onChange(changes)
            }}
          >
            {(entry) => (
              <ListBox.Item
                id={entry.code}
                textValue={`${entry.code} ${entry.description}`}
                className="wrap-anywhere"
              >
                <span className="min-w-0 flex-1">
                  <strong className="admin-icon-violet">{entry.code}</strong> {entry.description}
                  {entry.category && (
                    <span className="block text-xs text-muted">{entry.category}</span>
                  )}
                </span>
                <ListBox.ItemIndicator className="shrink-0" />
              </ListBox.Item>
            )}
          </ListBox>
          {catalog.isFetchNextPageError && (
            <p role="alert" className="px-2 py-1 text-xs text-danger">
              {t('Could not load more ICD-10 codes.')}
            </p>
          )}
          {catalog.hasNextPage && (
            <Button
              size="sm"
              variant="ghost"
              className="mt-1 min-h-9 w-full justify-start gap-2 rounded-lg bg-accent/10 px-2.5 font-semibold text-accent"
              isDisabled={catalog.isFetching}
              isPending={catalog.isFetchingNextPage}
              onPress={() => void catalog.fetchNextPage({ cancelRefetch: false })}
            >
              <ChevronDown size={15} aria-hidden="true" />
              {t(catalog.isFetchNextPageError ? 'Try again' : 'See more')}
            </Button>
          )}
        </div>
      ) : (
        <p className="text-sm text-muted">{t('No matching ICD-10 codes.')}</p>
      )}
    </>
  )
}
