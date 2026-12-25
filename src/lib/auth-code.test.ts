import { describe, expect, it } from 'vitest'
import {
  isCompleteOtpCode,
  normalizeOtpCode,
  OTP_RESEND_COOLDOWN_SECONDS,
  otpErrorKind,
} from './auth-code.js'

describe('email OTP code helpers', () => {
  it('normalizes pasted codes to 6 digits', () => {
    expect(normalizeOtpCode(' 12 34-56 ')).toBe('123456')
    expect(normalizeOtpCode('1234567')).toBe('123456')
    expect(normalizeOtpCode('abc')).toBe('')
  })

  it('accepts only complete 6-digit codes', () => {
    expect(isCompleteOtpCode('123456')).toBe(true)
    expect(isCompleteOtpCode('12345')).toBe(false)
    expect(isCompleteOtpCode('12345a')).toBe(false)
  })

  it('classifies Supabase OTP errors', () => {
    expect(otpErrorKind('Token has expired or is invalid')).toBe('expired')
    expect(otpErrorKind('Invalid token')).toBe('invalid')
    expect(otpErrorKind('Email rate limit exceeded')).toBe('rateLimited')
    expect(otpErrorKind('Network error')).toBe('other')
  })

  it('uses a 60s resend cooldown', () => {
    expect(OTP_RESEND_COOLDOWN_SECONDS).toBe(60)
  })
})
