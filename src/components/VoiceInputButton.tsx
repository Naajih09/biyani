import { useEffect, useRef, useState } from 'react'
import type { Lang } from '../../shared/templates.js'
import {
  getSpeechRecognitionCtor,
  isFatalVoiceError,
  MIC_BLOCKED_STEPS,
  readTranscripts,
  requestMicrophonePermission,
  shouldRestartRecognition,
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
 *
 * Listening is continuous and ends only when the seller taps Stop:
 * browsers (especially Chrome on Android) end recognition by
 * themselves when the seller pauses, so any browser-initiated end
 * while the seller still wants to talk restarts recognition
 * automatically, keeping everything said so far. The full transcript
 * is delivered once, on Stop.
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
  const [heard, setHeard] = useState('')
  const [interim, setInterim] = useState('')
  const [error, setError] = useState('')
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const finalRef = useRef('')
  /** True from the seller's tap to start until their tap on Stop. */
  const wantListeningRef = useRef(false)
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** Consecutive failed (re)starts, for backoff; reset on any result. */
  const restartAttemptsRef = useRef(0)
  const lastErrorRef = useRef<string | null>(null)
  const interimRef = useRef('')
  const launchedAtRef = useRef(0)
  // Latest callback without re-binding recognition handlers.
  const onTranscriptRef = useRef(onTranscript)
  onTranscriptRef.current = onTranscript

  useEffect(() => () => {
    wantListeningRef.current = false
    if (restartTimerRef.current) clearTimeout(restartTimerRef.current)
    recognitionRef.current?.abort()
  }, [])

  if (!supported) {
    return (
      <p className="mt-2 text-xs text-slate-500">
        Voice input is not supported in this browser yet — type the {contextLabel} instead,
        or open Biyani in Chrome on Android to talk.
      </p>
    )
  }

  /** End the session for good and deliver everything heard, once. */
  function finish() {
    wantListeningRef.current = false
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current)
      restartTimerRef.current = null
    }
    recognitionRef.current = null
    setListening(false)
    setInterim('')
    // Keep any last partial words the browser never finalised.
    if (interimRef.current) {
      finalRef.current = finalRef.current ? `${finalRef.current} ${interimRef.current}` : interimRef.current
      interimRef.current = ''
    }
    const text = finalRef.current.trim()
    finalRef.current = ''
    setHeard('')
    if (text) onTranscriptRef.current(text)
  }

  function stop() {
    wantListeningRef.current = false
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current)
      restartTimerRef.current = null
    }
    const recognition = recognitionRef.current
    if (recognition) {
      // onend fires after the last results flush, then finish() runs.
      try {
        recognition.stop()
      } catch {
        finish()
      }
    } else {
      // Between automatic restarts — nothing to stop, deliver now.
      finish()
    }
  }

  function scheduleRestart() {
    if (!wantListeningRef.current || restartTimerRef.current) return
    restartAttemptsRef.current += 1
    if (restartAttemptsRef.current > 8) {
      setError('Voice input keeps stopping on this browser. Tap “Say the sale” to try again, or type the sale instead.')
      finish()
      return
    }
    // Small backoff so a browser that ends instantly (e.g. offline)
    // is not restarted in a tight loop; pauses restart near-instantly.
    const delay = Math.min(250 * restartAttemptsRef.current, 2000)
    restartTimerRef.current = setTimeout(() => {
      restartTimerRef.current = null
      if (wantListeningRef.current) launch()
    }, delay)
  }

  function launch() {
    const Ctor = getSpeechRecognitionCtor()
    if (!Ctor) {
      finish()
      return
    }
    const recognition = new Ctor()
    recognition.lang = speechLangFor(lang)
    // Continuous: keep listening through pauses. Browsers that still
    // end on their own are restarted from onend below.
    recognition.continuous = true
    recognition.interimResults = true
    recognition.maxAlternatives = 1
    recognition.onstart = () => {
      lastErrorRef.current = null
    }
    recognition.onresult = (event) => {
      restartAttemptsRef.current = 0
      const { final, interim: partial } = readTranscripts(event)
      if (final) {
        finalRef.current = finalRef.current ? `${finalRef.current} ${final}` : final
        setHeard(finalRef.current)
      }
      interimRef.current = partial
      setInterim(partial)
    }
    recognition.onerror = (event) => {
      lastErrorRef.current = event.error
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        wantListeningRef.current = false
        setMicBlocked(true)
        return
      }
      if (isFatalVoiceError(event.error)) {
        wantListeningRef.current = false
        const message = voiceErrorMessage(event.error)
        if (message) setError(message)
      }
      // no-speech / aborted / network etc. are not shown: onend
      // restarts recognition while the seller still wants to talk.
    }
    recognition.onend = () => {
      if (recognitionRef.current === recognition) recognitionRef.current = null
      // A session that ran a while was healthy (e.g. ended on a
      // pause) — only rapid-fire ends count toward the restart cap.
      if (Date.now() - launchedAtRef.current > 2000) restartAttemptsRef.current = 0
      if (wantListeningRef.current && interimRef.current) {
        finalRef.current = finalRef.current ? `${finalRef.current} ${interimRef.current}` : interimRef.current
        interimRef.current = ''
        setHeard(finalRef.current)
      }
      setInterim('')
      if (wantListeningRef.current && shouldRestartRecognition(lastErrorRef.current)) {
        scheduleRestart()
      } else {
        finish()
      }
    }
    recognitionRef.current = recognition
    launchedAtRef.current = Date.now()
    try {
      recognition.start()
      setListening(true)
    } catch {
      recognitionRef.current = null
      if (wantListeningRef.current) scheduleRestart()
      else finish()
    }
  }

  async function start() {
    if (requesting || wantListeningRef.current) return
    setError('')
    setMicBlocked(false)
    setHeard('')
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
    interimRef.current = ''
    restartAttemptsRef.current = 0
    lastErrorRef.current = null
    wantListeningRef.current = true
    setListening(true)
    launch()
  }

  const spoken = [heard, interim].filter(Boolean).join(' ')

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
        {requesting ? 'Allow microphone in the popup…' : listening ? 'Listening… tap Stop when you finish' : `Say the ${contextLabel}`}
      </button>
      {listening && (
        <p className="mt-2 text-sm text-slate-600" role="status">
          {spoken
            ? `“${spoken}”`
            : 'Speak now — e.g. “Aisha bought 2 bags of rice 85k, paid 50k”. Take your time: it keeps listening through pauses until you tap Stop.'}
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
