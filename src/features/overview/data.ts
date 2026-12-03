export const statusFilters = ['all', 'Stable', 'Active', 'At risk', 'Review'] as const

export type StatusFilter = (typeof statusFilters)[number]
export type Period = '30d' | '90d' | '12m'
export type ChipColor = 'accent' | 'danger' | 'default' | 'success' | 'warning'

export const periods: Period[] = ['30d', '90d', '12m']

export const periodLabel: Record<Period, string> = {
  '12m': '12 months',
  '30d': '30 days',
  '90d': '90 days',
}

export function statusColor(status: string): ChipColor {
  switch (status) {
    case 'Active':
      return 'accent'
    case 'Stable':
      return 'success'
    case 'At risk':
      return 'warning'
    case 'Review':
      return 'danger'
    default:
      return 'default'
  }
}

export function matchesQuery(query: string, values: string[]) {
  const normalized = query.trim().toLowerCase()

  if (!normalized) return true

  return values.some((value) => value.toLowerCase().includes(normalized))
}

export function matchesStatus(filter: StatusFilter, status: string) {
  return filter === 'all' || filter === status
}
