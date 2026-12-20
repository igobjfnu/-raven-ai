import { useCallback, useEffect, useRef, useState } from 'react';

export type SpeechLanguage = 'ar-IQ' | 'ar-SA' | 'en-US';

interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternative;
}

interface SpeechRecognitionResultList {
  length: number;
  [index: number]: SpeechRecognitionResult;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultList;
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

interface SpeechRecognitionInstance extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: ((this: SpeechRecognitionInstance, ev: Event) => void) | null;
  onend: ((this: SpeechRecognitionInstance, ev: Event) => void) | null;
  onerror: ((this: SpeechRecognitionInstance, ev: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((this: SpeechRecognitionInstance, ev: SpeechRecognitionEventLike) => void) | null;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function mapSpeechErrorToArabic(code: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'تم رفض إذن الميكروفون. يرجى السماح للمتصفح بالوصول إلى الميكروفون ثم المحاولة مرة أخرى.';
    case 'no-speech':
      return 'لم يتم التقاط أي صوت. يرجى التحدث بوضوح بالقرب من الميكروفون.';
    case 'audio-capture':
      return 'لم يتم العثور على ميكروفون متصل أو جاهز للاستخدام.';
    case 'network':
      return 'تعذر الاتصال بخدمة التعرف على الكلام مؤقتاً.';
    case 'aborted':
      return '';
    default:
      return 'تعذر إتمام التعرف على الكلام حالياً. يرجى المحاولة مرة أخرى.';
  }
}

interface UseSpeechRecognitionOptions {
  language: SpeechLanguage;
  onFinalTranscript: (transcript: string) => void;
  getAuthToken?: () => Promise<string | null>;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] ?? '' : '';
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('تعذر قراءة التسجيل الصوتي.'));
    reader.readAsDataURL(blob);
  });
}

export function useSpeechRecognition({
  language,
  onFinalTranscript,
  getAuthToken,
}: UseSpeechRecognitionOptions) {
  const [hasWebSpeech] = useState(() => getSpeechRecognitionConstructor() !== null);
  const [hasMediaRecorder] = useState(
    () =>
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== 'undefined'
  );
  const isSupported = hasWebSpeech || hasMediaRecorder;

  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [speechError, setSpeechError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const shouldTranscribeOnStopRef = useRef(true);
  const onFinalRef = useRef(onFinalTranscript);
  const getAuthTokenRef = useRef(getAuthToken);

  useEffect(() => {
    onFinalRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  useEffect(() => {
    getAuthTokenRef.current = getAuthToken;
  }, [getAuthToken]);

  const cleanupMediaStream = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore cleanup error
        }
        recognitionRef.current = null;
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        shouldTranscribeOnStopRef.current = false;
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore cleanup error
        }
      }
      cleanupMediaStream();
    };
  }, [cleanupMediaStream]);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop error if already stopped
      }
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      shouldTranscribeOnStopRef.current = true;
      try {
        mediaRecorderRef.current.stop();
      } catch {
        cleanupMediaStream();
      }
    }
    setIsListening(false);
    setInterimTranscript('');
  }, [cleanupMediaStream]);

  const cancelListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore abort error
      }
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      shouldTranscribeOnStopRef.current = false;
      try {
        mediaRecorderRef.current.stop();
      } catch {
        cleanupMediaStream();
      }
    } else {
      cleanupMediaStream();
    }
    setIsListening(false);
    setInterimTranscript('');
  }, [cleanupMediaStream]);

  const startMediaRecorderFallback = useCallback(async () => {
    if (!hasMediaRecorder) {
      setSpeechError('المتصفح الحالي لا يدعم الوصول إلى الميكروفون.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      shouldTranscribeOnStopRef.current = true;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        cleanupMediaStream();
        setIsListening(false);
        const shouldTranscribe = shouldTranscribeOnStopRef.current;
        const chunks = audioChunksRef.current;
        audioChunksRef.current = [];

        if (!shouldTranscribe || chunks.length === 0) return;

        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 256) return;

        setIsTranscribing(true);
        try {
          const token = await getAuthTokenRef.current?.();
          if (!token) {
            throw new Error('يرجى تسجيل الدخول لاستخدام الإملاء الصوتي.');
          }
          const audioBase64 = await blobToBase64(blob);
          const res = await fetch('/api/transcribe', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              audioBase64,
              mimeType: blob.type || 'audio/webm',
              language,
            }),
          });
          const data = (await res.json()) as { text?: string; error?: string };
          if (!res.ok) {
            throw new Error(data.error || 'تعذر تحويل الصوت إلى نص.');
          }
          if (data.text?.trim()) {
            onFinalRef.current(data.text.trim());
          }
        } catch (err) {
          setSpeechError(
            err instanceof Error ? err.message : 'تعذر تحويل الكلام إلى نص حالياً.'
          );
        } finally {
          setIsTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsListening(true);
      setSpeechError(null);
    } catch {
      cleanupMediaStream();
      setSpeechError('تم رفض إذن الميكروفون أو تعذر تشغيله. يرجى السماح بالوصول إلى الميكروفون.');
    }
  }, [cleanupMediaStream, hasMediaRecorder, language]);

  const startListening = useCallback(() => {
    setSpeechError(null);
    setInterimTranscript('');

    // Prefer MediaRecorder -> RAVEN server transcription for Iraqi dialect (ar-IQ) when auth token provider exists,
    // or fallback to server transcription if Web Speech API is unavailable.
    const RecognitionCtor = getSpeechRecognitionConstructor();
    if (!RecognitionCtor || (language === 'ar-IQ' && hasMediaRecorder && getAuthTokenRef.current)) {
      if (hasMediaRecorder && getAuthTokenRef.current) {
        void startMediaRecorderFallback();
        return;
      }
      if (!RecognitionCtor) {
        setSpeechError('المتصفح الحالي لا يدعم الميكروفون أو التعرف على الصوت.');
        return;
      }
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore previous instance abort
      }
    }

    const recognition = new RecognitionCtor();
    recognition.lang = language;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setIsListening(true);
      setSpeechError(null);
    };

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      let finalSegment = '';
      let interimSegment = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0]?.transcript ?? '';
        if (result.isFinal) {
          finalSegment += text;
        } else {
          interimSegment += text;
        }
      }

      if (finalSegment.trim()) {
        onFinalRef.current(finalSegment.trim());
      }
      setInterimTranscript(interimSegment.trim());
    };

    recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
      if (event.error === 'network' && hasMediaRecorder && getAuthTokenRef.current) {
        recognitionRef.current = null;
        setIsListening(false);
        void startMediaRecorderFallback();
        return;
      }
      const msg = mapSpeechErrorToArabic(event.error);
      if (msg) {
        setSpeechError(msg);
      }
      setIsListening(false);
      setInterimTranscript('');
    };

    recognition.onend = () => {
      setIsListening(false);
      setInterimTranscript('');
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;

    try {
      recognition.start();
    } catch {
      if (hasMediaRecorder && getAuthTokenRef.current) {
        void startMediaRecorderFallback();
      } else {
        setSpeechError('تعذر بدء الاستماع عبر الميكروفون. يرجى المحاولة مرة أخرى.');
        setIsListening(false);
        recognitionRef.current = null;
      }
    }
  }, [hasMediaRecorder, language, startMediaRecorderFallback]);

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  }, [isListening, startListening, stopListening]);

  const clearSpeechError = useCallback(() => {
    setSpeechError(null);
  }, []);

  return {
    isSupported,
    isListening,
    isTranscribing,
    interimTranscript,
    speechError,
    startListening,
    stopListening,
    cancelListening,
    toggleListening,
    clearSpeechError,
  };
}
