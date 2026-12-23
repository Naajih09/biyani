import { useEffect, useRef, useState } from 'react'
import type { Lang } from '../../shared/templates.js'
import {
  getSpeechRecognitionCtor,
  readTranscripts,
  speechLangFor,
  voiceErrorMessage,
  type SpeechRecognitionLike,
} from '../lib/voice.js'

/**
 * Tap-to-talk voice input for the sale note (invoice + Books quick sale).
 *
 * Uses the browser's own speech recognition — Biyani never records or
 * uploads audio; only the transcript text is handed back, then the same
 * reviewable draft flow runs as for typed text. Nothing auto-sends.
 * Unsupported browsers get an honest type-instead note.
 */
export default function VoiceInputButton({
  lang,
  contextLabel,
  onTranscript,
}: {
  lang: Lang
  /** e.g. "invoice" or "sale" — used in labels. */
  contextLabel: string
  onTranscript: (text: string) => void
}) {
  const [supported] = useState(() => getSpeechRecognitionCtor() !== null)
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [error, setError] = useState('')
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const finalRef = useRef('')

  useEffect(() => () => recognitionRef.current?.abort(), [])

  if (!supported) {
    return (
      <p className="mt-2 text-xs text-slate-500">
        Voice input is not supported in this browser yet — type the {contextLabel} instead,
        or open Biyani in Chrome on Android to talk.
      </p>
    )
  }

  function stop() {
    recognitionRef.current?.stop()
  }

  function start() {
    const Ctor = getSpeechRecognitionCtor()
    if (!Ctor) return
    setError('')
    setInterim('')
    finalRef.current = ''
    const recognition = new Ctor()
    recognition.lang = speechLangFor(lang)
    recognition.continuous = false
    recognition.interimResults = true
    recognition.maxAlternatives = 1
    recognition.onresult = (event) => {
      const { final, interim: partial } = readTranscripts(event)
      if (final) finalRef.current = finalRef.current ? `${finalRef.current} ${final}` : final
      setInterim(partial)
    }
    recognition.onerror = (event) => {
      const message = voiceErrorMessage(event.error)
      if (message) setError(message)
    }
    recognition.onend = () => {
      setListening(false)
      setInterim('')
      recognitionRef.current = null
      const text = finalRef.current.trim()
      finalRef.current = ''
      if (text) onTranscript(text)
    }
    recognitionRef.current = recognition
    try {
      recognition.start()
      setListening(true)
    } catch {
      setError('Voice input could not start. Try again, or type the sale instead.')
      recognitionRef.current = null
    }
  }

  return (
    <div className="mt-2">
      <button
        type="button"
        aria-pressed={listening}
        aria-label={listening ? `Stop listening for ${contextLabel}` : `Say the ${contextLabel} by voice`}
        onClick={listening ? stop : start}
        className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 font-semibold transition ${
          listening
            ? 'border-rose-300 bg-rose-50 text-rose-700'
            : 'border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50'
        }`}
      >
        <span className="relative flex h-3 w-3" aria-hidden="true">
          {listening && (
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
          )}
          <span
            className={`relative inline-flex h-3 w-3 rounded-full ${listening ? 'bg-rose-600' : 'bg-emerald-600'}`}
          />
        </span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="9" y="2" width="6" height="12" rx="3" />
          <path d="M5 10a7 7 0 0 0 14 0" />
          <path d="M12 19v3" />
        </svg>
        {listening ? 'Listening… tap to stop' : `Say the ${contextLabel}`}
      </button>
      {listening && (
        <p className="mt-2 text-sm text-slate-600" role="status">
          {interim ? `“${interim}”` : 'Speak now — e.g. “Aisha bought 2 bags of rice 85k, paid 50k”.'}
        </p>
      )}
      {error && (
        <p className="mt-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800" role="alert">{error}</p>
      )}
    </div>
  )
}
