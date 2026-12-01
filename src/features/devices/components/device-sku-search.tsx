import { useState } from 'react'
import { ComboBox, Input, Label, ListBox } from '@heroui/react'
import { Search } from 'lucide-react'
import { useOrderSkus } from '@/hooks/use-order-lookups'
import { translate as t } from '@/i18n'
import type { OrderSku } from '@/services/order-services/order-lookup-services'

export function DeviceSkuSearch({
  source,
  value,
  disabled,
  onSelect,
}: {
  source: Parameters<typeof useOrderSkus>[0]
  value: string
  disabled: boolean
  onSelect: (sku: OrderSku) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const query = draft?.trim().toLowerCase() ?? ''
  const pylo = useOrderSkus('pylo')
  const smartMeter = useOrderSkus('smart_meter')
  const loading = pylo.isFetching || smartMeter.isFetching
  const loadError = pylo.isError || smartMeter.isError
  const catalog = [...(pylo.data ?? []), ...(smartMeter.data ?? [])]
  const selectedName =
    catalog.find((sku) => sku.sku === value && (!source || sku.source === source))?.name?.trim() ||
    value
  const options = query
    ? catalog
        .filter((sku) => sku.name?.toLowerCase().includes(query))
        .map((sku) => ({ ...sku, id: `${sku.source}:${sku.sku}` }))
    : []

  return (
    <ComboBox
      className="min-w-0 sm:col-span-2"
      fullWidth
      inputValue={draft ?? selectedName}
      selectedKey={null}
      items={options}
      menuTrigger="input"
      allowsEmptyCollection={!!query}
      allowsCustomValue
      isDisabled={disabled}
      onInputChange={setDraft}
      onBlur={() => setDraft(null)}
      onSelectionChange={(key) => {
        const sku = options.find(({ id }) => id === key)
        if (!sku) return
        onSelect(sku)
        setDraft(null)
      }}
    >
      <Label className="sr-only">{t('Search by name')}</Label>
      <div className="device-sku-search-input">
        <span className="device-sku-search-icon" aria-hidden>
          <Search size={17} />
        </span>
        <Input
          className="w-full"
          placeholder={t('Search by name')}
          autoComplete="off"
          onFocus={(event) => event.currentTarget.select()}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !options.length) event.preventDefault()
          }}
        />
      </div>
      <ComboBox.Popover
        placement="bottom start"
        className="device-options-popover w-(--trigger-width) max-w-[calc(100vw-2rem)]"
      >
        <ListBox
          aria-label={t('SKU')}
          renderEmptyState={() => (
            <p className="p-4 text-sm text-muted">
              {t(
                loading
                  ? 'Searching SKUs…'
                  : loadError
                    ? 'SKU search is unavailable.'
                    : 'No matching SKUs.',
              )}
            </p>
          )}
        >
          {(sku: (typeof options)[number]) => (
            <ListBox.Item id={sku.id} textValue={sku.name ?? sku.sku}>
              <span className="min-w-0 wrap-anywhere whitespace-normal">
                <span className="font-semibold">{sku.name ?? sku.sku}</span>
                {sku.name && sku.name !== sku.sku && (
                  <span className="ms-2 text-muted">{sku.sku}</span>
                )}
              </span>
              <span className="ms-auto shrink-0 whitespace-nowrap rounded-full border border-border px-2 py-0.5 text-xs font-medium text-muted">
                {t(sku.source === 'smart_meter' ? 'Smart Meter' : 'Pylo')}
              </span>
              <ListBox.ItemIndicator />
            </ListBox.Item>
          )}
        </ListBox>
      </ComboBox.Popover>
    </ComboBox>
  )
}
