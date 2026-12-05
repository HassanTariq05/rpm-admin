import { handleRpmEncounterEmail } from '../server/rpm-encounter-email.js'

export function POST(request: Request) {
  return handleRpmEncounterEmail(request, {
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    OPENAI_RPM_MODEL: process.env.OPENAI_RPM_MODEL,
    VITE_API_BASE_URL: process.env.VITE_API_BASE_URL,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    RPM_EMAIL_FROM: process.env.RPM_EMAIL_FROM,
  })
}
