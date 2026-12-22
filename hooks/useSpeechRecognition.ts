import { useCallback, useEffect, useRef, useState } from 'react';
import { logger } from '../services/logger';
import {
  type DictationProblem,
  problemFromCode,
  problemFromError,
  reportDictationProblem,
} from '../services/voice/dictationProblem';
import { recognitionLanguage } from '../services/voice/recognitionLanguage';
import {
  ensureWebSpeechConsent,
  isWebSpeechBlocked,
  onWebSpeechBlocked,
} from '../services/voice/webSpeechConsent';
import type { ISpeechRecognition } from '../types';

const MIC_TIMEOUT_MS = 8000; // 8 Sekunden ohne Ergebnis → Timeout

const stripControlChars = (value: string): string => {
  let result = '';
  for (const char of String(value)) {
    const code = char.charCodeAt(0);
    result += code < 0x20 || code === 0x7f || (code >= 0x80 && code <= 0x9f) ? ' ' : char;
  }
  return result;
};

const sanitizeSpeechTranscript = (text: string): string =>
  stripControlChars(text).replace(/\s+/g, ' ').trim().slice(0, 1024);

const speechRecognitionConstructor = () =>
  typeof window === 'undefined'
    ? undefined
    : window.SpeechRecognition || window.webkitSpeechRecognition;

export const useSpeechRecognition = () => {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [micError, setMicError] = useState<DictationProblem | null>(null);
  const recognitionRef = useRef<ISpeechRecognition | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isListeningRef = useRef(false);
  /** Bumped by every start request and every stop; a start resumes after the consent dialog only while it is the latest. */
  const startRequestRef = useRef(0);

  useEffect(() => {
    isListeningRef.current = isListening;
  }, [isListening]);

  const clearMicTimeout = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  /** Ends the session and tells the user why; the microphones themselves have no room for a message. */
  const fail = useCallback(
    (problem: DictationProblem) => {
      clearMicTimeout();
      isListeningRef.current = false;
      setIsListening(false);
      setMicError(problem);
      void reportDictationProblem(problem);
    },
    [clearMicTimeout],
  );

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const SpeechRecognition = speechRecognitionConstructor();
      if (SpeechRecognition) {
        recognitionRef.current = new SpeechRecognition();
        if (recognitionRef.current) {
          recognitionRef.current.continuous = true;
          recognitionRef.current.interimResults = true;

          // QNBS-v3 (#1475): counted from the real start; the system may still be asking for permission after start().
          recognitionRef.current.onstart = () => {
            clearMicTimeout();
            timeoutRef.current = setTimeout(() => {
              if (isListeningRef.current) {
                recognitionRef.current?.stop();
                fail('noSpeech');
              }
            }, MIC_TIMEOUT_MS);
          };

          recognitionRef.current.onresult = (event) => {
            clearMicTimeout();
            setMicError(null);
            let finalTranscript = '';
            for (let i = event.resultIndex; i < event.results.length; ++i) {
              const result = event.results[i];
              if (result?.isFinal && result[0]?.transcript) {
                finalTranscript += result[0].transcript;
              }
            }
            const sanitizedTranscript = sanitizeSpeechTranscript(finalTranscript);
            if (sanitizedTranscript) {
              setTranscript(sanitizedTranscript);
            }
          };

          recognitionRef.current.onend = () => {
            clearMicTimeout();
            if (isListeningRef.current) {
              setIsListening(false);
            }
          };

          recognitionRef.current.onerror = (event) => {
            // A session the user or the timeout already ended may still report an error; it needs no second message.
            if (!isListeningRef.current || event.error === 'aborted') return;
            logger.error('Speech recognition error', event.error);

            fail(problemFromCode(event.error));
          };
        }
      }
    }

    return () => {
      clearMicTimeout();
      recognitionRef.current?.stop();
      // A start still waiting for consent belongs to this instance; clearing it keeps that start from capturing later.
      recognitionRef.current = null;
    };
  }, [clearMicTimeout, fail]);

  const startListening = useCallback(async () => {
    const recognition = recognitionRef.current;
    if (!recognition || isListeningRef.current) return;
    // QNBS-v3 (#1261): a local-only AI mode blocks Web Speech outright, whatever consent is stored; tell the user why.
    if (isWebSpeechBlocked()) {
      fail('localOnly');
      return;
    }
    const request = ++startRequestRef.current;
    // QNBS-v3 (#1261): Web Speech sends the audio to the browser vendor; no start without the stored consent.
    if (!(await ensureWebSpeechConsent())) return;
    // The control may have unmounted, remounted with a new instance, or been stopped while the consent dialog was open.
    const current = recognitionRef.current === recognition && startRequestRef.current === request;
    if (current && !isListeningRef.current) {
      setTranscript('');
      setMicError(null);
      try {
        recognition.lang = recognitionLanguage(); // read at every start, so a changed app language applies at once
        recognition.start();
        // QNBS-v3 (#1261): set at once, not by the effect, so a stop (e.g. a local-only switch) right after the start sees it.
        isListeningRef.current = true;
        setIsListening(true);
      } catch (e) {
        logger.error('Failed to start recognition', e);
        fail(problemFromError(e));
      }
    }
  }, [fail]);

  const stopListening = useCallback(() => {
    clearMicTimeout();
    startRequestRef.current += 1; // a start still waiting for the consent dialog never begins capture
    if (recognitionRef.current && isListeningRef.current) {
      recognitionRef.current.stop();
      isListeningRef.current = false;
      setIsListening(false);
    }
  }, [clearMicTimeout]);

  // QNBS-v3 (#1261): a switch to a local-only AI mode ends a running Web Speech recognition at once.
  useEffect(() => onWebSpeechBlocked(stopListening), [stopListening]);

  const toggleListening = useCallback(() => {
    if (isListeningRef.current) {
      stopListening();
    } else {
      void startListening();
    }
  }, [startListening, stopListening]);

  return {
    /** False where the platform has no speech recognition (the Linux desktop app); a microphone would do nothing there. */
    isSupported: speechRecognitionConstructor() !== undefined,
    isListening,
    transcript,
    micError,
    startListening,
    stopListening,
    toggleListening,
    setTranscript,
  };
};
