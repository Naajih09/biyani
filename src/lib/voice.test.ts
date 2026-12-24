import { describe, expect, it } from 'vitest'
import {
  appendTranscript,
  getSpeechRecognitionCtor,
  isFatalVoiceError,
  MIC_BLOCKED_STEPS,
  requestMicrophonePermission,
  readTranscripts,
  shouldRestartRecognition,
  speechLangFor,
  voiceErrorMessage,
} from './voice.js'

describe('voice input helpers', () => {
  it('maps Biyani languages to recogniser locales', () => {
    expect(speechLangFor('en')).toBe('en-NG')
    expect(speechLangFor('pcm')).toBe('en-NG')
    expect(speechLangFor('ha')).toBe('ha-NG')
    expect(speechLangFor('yo')).toBe('yo-NG')
    expect(speechLangFor('ig')).toBe('ig-NG')
  })

  it('appends spoken text to typed text cleanly', () => {
    expect(appendTranscript('', 'Aisha bought rice')).toBe('Aisha bought rice')
    expect(appendTranscript('Aisha bought', '2 bags 85k')).toBe('Aisha bought 2 bags 85k')
    expect(appendTranscript('Aisha bought ', '  paid 50k ')).toBe('Aisha bought paid 50k')
    expect(appendTranscript('typed', '   ')).toBe('typed')
  })

  it('detects standard and webkit-prefixed recognition, else unsupported', () => {
    class Fake {}
    expect(getSpeechRecognitionCtor({ SpeechRecognition: Fake })).toBe(Fake)
    expect(getSpeechRecognitionCtor({ webkitSpeechRecognition: Fake })).toBe(Fake)
    expect(getSpeechRecognitionCtor({})).toBeNull()
    expect(getSpeechRecognitionCtor(undefined)).toBeNull()
  })

  it('splits final and interim transcripts', () => {
    const event = {
      resultIndex: 0,
      results: [
        { isFinal: true, 0: { transcript: 'Aisha bought 2 bags of rice 85k' } },
        { isFinal: false, 0: { transcript: 'paid fif' } },
      ],
    }
    expect(readTranscripts(event)).toEqual({
      final: 'Aisha bought 2 bags of rice 85k',
      interim: 'paid fif',
    })
  })

  it('requests mic permission via getUserMedia and stops tracks at once', async () => {
    let stopped = 0
    const granted = {
      getUserMedia: async () => ({ getTracks: () => [{ stop: () => { stopped++ } }] }),
    }
    await expect(requestMicrophonePermission(granted)).resolves.toBe('granted')
    expect(stopped).toBe(1)
    const denied = {
      getUserMedia: async () => { throw Object.assign(new Error('x'), { name: 'NotAllowedError' }) },
    }
    await expect(requestMicrophonePermission(denied)).resolves.toBe('denied')
    const missing = {
      getUserMedia: async () => { throw Object.assign(new Error('x'), { name: 'NotFoundError' }) },
    }
    await expect(requestMicrophonePermission(missing)).resolves.toBe('unavailable')
    await expect(requestMicrophonePermission(undefined)).resolves.toBe('unavailable')
    expect(MIC_BLOCKED_STEPS.join(' ')).toMatch(/Allow/)
  })

  it('auto-restarts after pauses, stops only on fatal errors', () => {
    // Browser ended by itself (pause) or no-speech: keep listening
    // until the seller taps Stop.
    expect(shouldRestartRecognition(null)).toBe(true)
    expect(shouldRestartRecognition('no-speech')).toBe(true)
    expect(shouldRestartRecognition('aborted')).toBe(true)
    expect(shouldRestartRecognition('network')).toBe(true)
    // Restarting cannot fix these.
    for (const code of ['not-allowed', 'service-not-allowed', 'audio-capture', 'language-not-supported']) {
      expect(isFatalVoiceError(code)).toBe(true)
      expect(shouldRestartRecognition(code)).toBe(false)
    }
    expect(isFatalVoiceError('no-speech')).toBe(false)
  })

  it('explains recognition errors in plain language', () => {
    expect(voiceErrorMessage('not-allowed')).toMatch(/permission/i)
    expect(voiceErrorMessage('no-speech')).toMatch(/No speech/i)
    expect(voiceErrorMessage('network')).toMatch(/internet/i)
    expect(voiceErrorMessage('aborted')).toBe('')
  })
})
