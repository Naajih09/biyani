import type { Lang } from '../../shared/templates.js'

/**
 * Voice input helpers (Web Speech API).
 *
 * Biyani does not record or upload audio: recognition is done by the
 * seller's own browser (SpeechRecognition / webkitSpeechRecognition,
 * e.g. Chrome on Android) and only the resulting text reaches Biyani,
 * exactly as if typed. Browsers without the API (notably Firefox and
 * some in-app webviews) get an honest "type instead" fallback.
 */

/** BCP-47 tag to ask the browser recogniser for, per Biyani language. */
export function speechLangFor(lang: Lang): string {
  switch (lang) {
    case 'ha':
      return 'ha-NG'
    case 'yo':
      return 'yo-NG'
    case 'ig':
      return 'ig-NG'
    // Nigerian Pidgin has no widely-supported recogniser locale;
    // en-NG transcribes market Pidgin best in practice, and the
    // multilingual draft parser still reads the result.
    case 'pcm':
    case 'en':
    default:
      return 'en-NG'
  }
}

/** Append a spoken phrase to existing typed text without doubling spaces. */
export function appendTranscript(existing: string, transcript: string): string {
  const spoken = transcript.trim()
  if (!spoken) return existing
  const base = existing.trimEnd()
  return base ? `${base} ${spoken}` : spoken
}

export type MicPermission = 'granted' | 'denied' | 'unavailable'

interface MediaDevicesLike {
  getUserMedia: (constraints: { audio: boolean }) => Promise<{
    getTracks: () => Array<{ stop: () => void }>
  }>
}

/**
 * Ask the browser for microphone access first, so the seller gets the
 * normal "Allow microphone?" popup before recognition starts (some
 * browsers silently fail recognition with not-allowed instead of
 * prompting). The stream is stopped immediately — Biyani never records
 * or uploads audio; recognition itself is done by the browser.
 */
export async function requestMicrophonePermission(
  mediaDevices: MediaDevicesLike | undefined =
    typeof navigator !== 'undefined'
      ? (navigator.mediaDevices as MediaDevicesLike | undefined)
      : undefined,
): Promise<MicPermission> {
  if (!mediaDevices?.getUserMedia) return 'unavailable'
  try {
    const stream = await mediaDevices.getUserMedia({ audio: true })
    stream.getTracks().forEach((track) => track.stop())
    return 'granted'
  } catch (err) {
    const name = (err as { name?: string } | null)?.name ?? ''
    if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'unavailable'
    return 'denied'
  }
}

/** Step-by-step unblock instructions shown when the mic is denied. */
export const MIC_BLOCKED_STEPS: string[] = [
  'Tap the lock / tune icon at the left of the address bar.',
  'Tap Permissions (or Site settings), then Microphone.',
  'Choose Allow, come back here, and tap “Say the sale” again.',
  'Still blocked? Chrome Settings → Site settings → Microphone → biyani.com.ng → Allow. Or just type the sale instead.',
]

/** Plain-language message for a SpeechRecognition error code. */
export function voiceErrorMessage(code: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone permission was blocked, so Biyani cannot hear you yet.'
    case 'no-speech':
      return 'No speech heard. Tap the mic and say the sale again, closer to the phone.'
    case 'audio-capture':
      return 'No microphone found on this device. Type the sale instead.'
    case 'network':
      return 'Voice recognition needs internet on this browser and the connection dropped. Try again, or type the sale.'
    case 'language-not-supported':
      return 'Voice recognition does not support this language on your browser yet. Try English, or type the sale.'
    case 'aborted':
      return ''
    default:
      return 'Voice input stopped unexpectedly. Try again, or type the sale instead.'
  }
}

/**
 * Errors after which restarting recognition cannot help — the seller
 * must fix permission/device/language first. Everything else
 * (notably `no-speech` when they pause to think, and `aborted`)
 * is a normal browser-initiated end: while the seller still wants
 * to talk, recognition is restarted automatically and only their
 * tap on Stop ends the session.
 */
const FATAL_VOICE_ERRORS = new Set([
  'not-allowed',
  'service-not-allowed',
  'audio-capture',
  'language-not-supported',
])

export function isFatalVoiceError(code: string): boolean {
  return FATAL_VOICE_ERRORS.has(code)
}

/** Should recognition auto-restart after ending with this error (if any)? */
export function shouldRestartRecognition(errorCode: string | null): boolean {
  return errorCode === null || !isFatalVoiceError(errorCode)
}

export interface SpeechRecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  start: () => void
  stop: () => void
  abort: () => void
  onstart: (() => void) | null
  onresult: ((event: SpeechResultEventLike) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
}

export interface SpeechResultEventLike {
  resultIndex: number
  results: ArrayLike<{
    isFinal: boolean
    0: { transcript: string }
  }>
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike

/** The browser's SpeechRecognition constructor, or null if unsupported. */
export function getSpeechRecognitionCtor(
  win: Record<string, unknown> | undefined =
    typeof window !== 'undefined' ? (window as unknown as Record<string, unknown>) : undefined,
): SpeechRecognitionCtor | null {
  if (!win) return null
  const ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition
  return typeof ctor === 'function' ? (ctor as SpeechRecognitionCtor) : null
}

export function voiceSupported(): boolean {
  return getSpeechRecognitionCtor() !== null
}

/** Split a recognition result event into final + interim transcript text. */
export function readTranscripts(event: SpeechResultEventLike): { final: string; interim: string } {
  let final = ''
  let interim = ''
  for (let i = event.resultIndex; i < event.results.length; i++) {
    const result = event.results[i]
    const text = result[0]?.transcript ?? ''
    if (result.isFinal) final += text
    else interim += text
  }
  return { final: final.trim(), interim: interim.trim() }
}
