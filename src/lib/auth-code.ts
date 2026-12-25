/** Email one-time-code helpers (Supabase Auth OTP). */

/** Seconds to wait before offering "resend code" (matches Supabase's
 *  default per-email OTP rate limit window). */
export const OTP_RESEND_COOLDOWN_SECONDS = 60

/** Supabase email OTP length configured for Biyani. */
export const OTP_CODE_LENGTH = 6

/** Keep digits only, capped at the code length (paste-friendly). */
export function normalizeOtpCode(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, OTP_CODE_LENGTH)
}

export function isCompleteOtpCode(code: string): boolean {
  return new RegExp(`^\\d{${OTP_CODE_LENGTH}}$`).test(code)
}

/** Map Supabase OTP errors to a stable kind the UI translates. */
export type OtpErrorKind = 'expired' | 'invalid' | 'rateLimited' | 'other'

export function otpErrorKind(message: string): OtpErrorKind {
  const m = message.toLowerCase()
  if (m.includes('expired')) return 'expired'
  if (m.includes('rate limit') || m.includes('too many') || m.includes('security purposes'))
    return 'rateLimited'
  if (m.includes('invalid') || m.includes('token') || m.includes('otp')) return 'invalid'
  return 'other'
}
