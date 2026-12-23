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

/** Plain-language message for a SpeechRecognition error code. */
export function voiceErrorMessage(code: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone permission was blocked. Allow microphone access for this site, or type the sale instead.'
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

export interface SpeechRecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  start: () => void
  stop: () => void
  abort: () => void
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
