import type { ReactNode } from 'react'
import { ListBox, SearchField, Autocomplete } from '@heroui/react'
import { useAppTranslation } from '@/i18n'

export function OrganizationChoice({
  value,
  options,
  icon,
  disabled,
  onValueChange,
}: {
  value: string
  options: { id: string; label: string }[]
  icon: ReactNode
  disabled?: boolean
  onValueChange: (value: string) => void
}) {
  const { t } = useAppTranslation()

  return (
    <Autocomplete
      fullWidth
      isDisabled={disabled}
      value={value || null}
      onChange={(key: any) => {
        if (key == null) return
        onValueChange(String(key))
      }}
      aria-label={t('Organization')}
      placeholder={t('Select organization')}
      className="min-w-[190px] max-w-[230px]"
    >
      <Autocomplete.Trigger>
        <span className="flex min-w-0 items-center gap-2">
          <span aria-hidden="true" className="shrink-0">
            {icon}
          </span>
          <Autocomplete.Value className="min-w-0 truncate" />
        </span>
        <Autocomplete.Indicator />
      </Autocomplete.Trigger>

      <Autocomplete.Popover className="patient-options-popover">
        <Autocomplete.Filter
          filter={(text: any, query: any) => text.toLowerCase().includes(query.toLowerCase())}
        >
          <SearchField aria-label={t('Search organization')} autoFocus>
            <SearchField.Group>
              <SearchField.SearchIcon />
              <SearchField.Input placeholder={t('Search…')} />
              <SearchField.ClearButton />
            </SearchField.Group>
          </SearchField>

          <ListBox
            items={options}
            aria-label={t('Organizations')}
            renderEmptyState={() => (
              <p className="p-4 text-sm text-muted">{t('No matches found.')}</p>
            )}
          >
            {(option) => (
              <ListBox.Item id={option.id} textValue={option.label}>
                {option.label}
                <ListBox.ItemIndicator />
              </ListBox.Item>
            )}
          </ListBox>
        </Autocomplete.Filter>
      </Autocomplete.Popover>
    </Autocomplete>
  )
}
