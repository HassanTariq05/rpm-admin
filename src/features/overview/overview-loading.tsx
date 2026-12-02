import { Card } from '@heroui/react'
import type { CSSProperties } from 'react'

const panelStyle: CSSProperties = {
  borderRadius: 16,
  boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)',
}

export function OverviewLoading() {
  return (
    <div className="flex flex-col gap-8 animate-pulse" aria-busy="true">
      <div className="grid gap-4 lg:grid-cols-3">
        {[1, 2, 3].map((item) => (
          <Card
            key={item}
            className="border border-separator bg-surface"
            style={{ ...panelStyle, padding: 20 }}
          >
            <div className="h-4 w-32 rounded-md bg-default" />
            <div className="mt-5 h-9 w-24 rounded-md bg-default" />
            <div className="mt-3 h-3 w-40 rounded-md bg-default" />
          </Card>
        ))}
      </div>

      <div>
        <div className="mb-3 h-5 w-44 rounded-md bg-default" />
        <div className="grid gap-4 lg:grid-cols-3">
          {[1, 2, 3].map((item) => (
            <Card
              key={item}
              className="border border-separator bg-surface"
              style={{ ...panelStyle, padding: 20 }}
            >
              <div className="h-4 w-32 rounded-md bg-default" />
              <div className="mt-5 h-9 w-20 rounded-md bg-default" />
              <div className="mt-3 h-3 w-full rounded-md bg-default" />
            </Card>
          ))}
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        {[1, 2].map((item) => (
          <Card
            key={item}
            className="border border-separator bg-surface"
            style={{ ...panelStyle, padding: 20 }}
          >
            <div className="h-5 w-40 rounded-md bg-default" />
            <div className="mt-6 h-52 rounded-lg bg-default" />
          </Card>
        ))}
      </div>

      <Card className="border border-separator bg-surface" style={{ ...panelStyle, padding: 20 }}>
        <div className="h-5 w-40 rounded-md bg-default" />
        <div className="mt-6 h-48 rounded-lg bg-default" />
      </Card>
    </div>
  )
}
