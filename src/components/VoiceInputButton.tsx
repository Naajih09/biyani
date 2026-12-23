import { useEffect, useRef, useState } from 'react'
import type { Lang } from '../../shared/templates.js'
import {
  getSpeechRecognitionCtor,
  MIC_BLOCKED_STEPS,
  readTranscripts,
  requestMicrophonePermission,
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
  const [requesting, setRequesting] = useState(false)
  const [micBlocked, setMicBlocked] = useState(false)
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

  async function start() {
    const Ctor = getSpeechRecognitionCtor()
    if (!Ctor || requesting) return
    setError('')
    setMicBlocked(false)
    setInterim('')
    // Trigger the browser's own "Allow microphone?" popup first —
    // recognition alone silently fails on some browsers when blocked.
    setRequesting(true)
    const permission = await requestMicrophonePermission()
    setRequesting(false)
    if (permission === 'denied') {
      setMicBlocked(true)
      return
    }
    if (permission === 'unavailable') {
      setError('No microphone found on this device. Type the sale instead.')
      return
    }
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
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setMicBlocked(true)
        return
      }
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
        disabled={requesting}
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
        {requesting ? 'Allow microphone in the popup…' : listening ? 'Listening… tap to stop' : `Say the ${contextLabel}`}
      </button>
      {listening && (
        <p className="mt-2 text-sm text-slate-600" role="status">
          {interim ? `“${interim}”` : 'Speak now — e.g. “Aisha bought 2 bags of rice 85k, paid 50k”.'}
        </p>
      )}
      {requesting && (
        <p className="mt-2 text-sm text-slate-600" role="status">
          Your browser is asking for microphone access — tap <strong>Allow</strong> in the popup.
          Biyani does not record or upload audio.
        </p>
      )}
      {micBlocked && (
        <div className="mt-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900" role="alert">
          <p className="font-semibold">Microphone is blocked for Biyani.</p>
          <ol className="mt-1.5 list-decimal space-y-1 pl-5">
            {MIC_BLOCKED_STEPS.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <button
            type="button"
            onClick={start}
            className="mt-2.5 inline-flex min-h-11 items-center rounded-lg bg-amber-600 px-4 py-2 font-semibold text-white"
          >
            I allowed it — try again
          </button>
        </div>
      )}
      {error && (
        <p className="mt-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800" role="alert">{error}</p>
      )}
    </div>
  )
}
