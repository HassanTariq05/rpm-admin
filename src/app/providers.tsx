import { useAppTranslation, translate as t } from '@/i18n'
import { QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import { Toaster } from 'sonner'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { PreferencesProvider } from '@/app/context/preferences-context'
import { queryClient } from '@/lib/query-client'
import { useTheme } from '@/contexts/theme-context'
import { AuthProvider } from '@/app/context/auth-provider'
import { OverviewProvider } from '@/features/overview/overview-context'

export function AppProviders({ children }: { children: ReactNode }) {
  useAppTranslation()
  const { theme } = useTheme()

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <PreferencesProvider>
          <OverviewProvider>
            {children}
            {createPortal(
              <div data-live-announcer="true">
                <Toaster
                  theme={theme}
                  containerAriaLabel={t('Notifications')}
                  toastOptions={{ closeButtonAriaLabel: t('Close') }}
                  className="app-toaster"
                  position="bottom-right"
                  richColors
                  closeButton
                />
              </div>,
              document.body,
            )}
            {import.meta.env.DEV ? <ReactQueryDevtools initialIsOpen={false} /> : null}
          </OverviewProvider>
        </PreferencesProvider>
      </AuthProvider>
    </QueryClientProvider>
  )
}
