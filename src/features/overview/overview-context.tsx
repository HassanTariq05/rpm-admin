'use client'

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'

import { type StatusFilter } from './data'

type OverviewState = {
  query: string
  setQuery: (value: string) => void
  statusFilter: StatusFilter
  setStatusFilter: (value: StatusFilter) => void
  sidebarOpen: boolean
  setSidebarOpen: (value: boolean) => void
  toggleSidebar: () => void
  clearFilters: () => void
}

const OverviewContext = createContext<OverviewState | null>(null)

export function OverviewProvider({ children }: { children: ReactNode }) {
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [sidebarOpen, setSidebarOpen] = useState(true)

  const value = useMemo<OverviewState>(
    () => ({
      query,
      setQuery,
      statusFilter,
      setStatusFilter,
      sidebarOpen,
      setSidebarOpen,
      toggleSidebar: () => setSidebarOpen((open) => !open),
      clearFilters: () => {
        setQuery('')
        setStatusFilter('all')
      },
    }),
    [query, sidebarOpen, statusFilter],
  )

  return <OverviewContext.Provider value={value}>{children}</OverviewContext.Provider>
}

export function useOverview() {
  const context = useContext(OverviewContext)

  if (!context) {
    throw new Error('useOverview must be used within OverviewProvider')
  }

  return context
}
