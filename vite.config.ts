import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'
import { reportAiVite } from './server/report-ai-vite.ts'

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    reportAiVite(
      loadEnv(mode, process.cwd(), [
        'OPENAI_',
        'VITE_API_BASE_URL',
        'RESEND_API_KEY',
        'RPM_EMAIL_FROM',
      ]),
    ),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
}))
