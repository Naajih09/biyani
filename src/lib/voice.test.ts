import { describe, expect, it } from 'vitest'
import {
  appendTranscript,
  getSpeechRecognitionCtor,
  readTranscripts,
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

  it('explains recognition errors in plain language', () => {
    expect(voiceErrorMessage('not-allowed')).toMatch(/permission/i)
    expect(voiceErrorMessage('no-speech')).toMatch(/No speech/i)
    expect(voiceErrorMessage('network')).toMatch(/internet/i)
    expect(voiceErrorMessage('aborted')).toBe('')
  })
})
