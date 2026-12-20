import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AudioLines,
  Hand,
  Loader2,
  Mic,
  MicOff,
  PhoneOff,
  RefreshCw,
  Volume2,
} from 'lucide-react';
import {
  clampVoicePitch,
  clampVoiceReverb,
  clampVoiceVolume,
  createVoiceEffectChain,
  DEFAULT_VOICE_EFFECT,
  DEFAULT_VOICE_PITCH,
  DEFAULT_VOICE_REVERB,
  DEFAULT_VOICE_SOUND_EFFECTS,
  PLAYBACK_SPEED_OPTIONS,
  playUiSoundCue,
  sanitizePlaybackRate,
  sanitizeVoiceEffect,
  sanitizeVoiceTone,
  type VoiceEffectChainHandle,
  VOICE_TONE_CATALOG,
} from '../lib/audioEffects';
import type { VoiceEffect, VoiceSettings, VoiceTone } from '../types/chat';
import { RavenLogo } from './RavenLogo';

type LiveVoiceState =
  | 'connecting'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'muted'
  | 'error';

interface VoiceCallOverlayProps {
  isOpen: boolean;
  user: User;
  voiceSettings: VoiceSettings;
  onUpdateVoiceSettings: (next: VoiceSettings) => void;
  onPersistVoiceTurn?: (userText: string, assistantText: string) => void;
  onClose: () => void;
}

function float32ToResampledPcm16Base64(
  input: Float32Array,
  sourceSampleRate: number,
  targetSampleRate = 16000
): { base64: string; rms: number } {
  let sumSq = 0;
  for (let i = 0; i < input.length; i++) {
    const sample = input[i] ?? 0;
    sumSq += sample * sample;
  }
  const rms = Math.sqrt(sumSq / Math.max(1, input.length));

  const ratio = sourceSampleRate / targetSampleRate;
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const pcm16 = new Int16Array(outputLength);

  for (let i = 0; i < outputLength; i++) {
    const idx = Math.min(input.length - 1, Math.floor(i * ratio));
    const clamped = Math.max(-1, Math.min(1, input[idx] ?? 0));
    pcm16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }

  const bytes = new Uint8Array(pcm16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return { base64: btoa(binary), rms };
}

function base64Pcm24kToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const byteLength = binary.length;
  const bytes = new Uint8Array(byteLength);
  for (let i = 0; i < byteLength; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const float32 = new Float32Array(sampleCount);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < sampleCount; i++) {
    const int16 = view.getInt16(i * 2, true);
    float32[i] = int16 / 32768;
  }
  return float32;
}

export function VoiceCallOverlay({
  isOpen,
  user,
  voiceSettings,
  onUpdateVoiceSettings,
  onPersistVoiceTurn,
  onClose,
}: VoiceCallOverlayProps) {
  const [voiceState, setVoiceState] = useState<LiveVoiceState>('connecting');
  const [isMuted, setIsMuted] = useState(false);
  const [userCaption, setUserCaption] = useState('');
  const [ravenCaption, setRavenCaption] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [sessionNonce, setSessionNonce] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const outputChainRef = useRef<VoiceEffectChainHandle | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef<number>(0);

  const isMutedRef = useRef(isMuted);
  const voiceStateRef = useRef<LiveVoiceState>(voiceState);
  const playbackRateRef = useRef<number>(sanitizePlaybackRate(voiceSettings.playbackRate));
  const volumeRef = useRef<number>(clampVoiceVolume(voiceSettings.voiceVolume));
  const effectRef = useRef<VoiceEffect>(sanitizeVoiceEffect(voiceSettings.voiceEffect));
  const pitchRef = useRef<number>(clampVoicePitch(voiceSettings.voicePitch));
  const reverbRef = useRef<number>(clampVoiceReverb(voiceSettings.voiceReverb));
  const soundEffectsRef = useRef<boolean>(
    voiceSettings.voiceSoundEffects ?? DEFAULT_VOICE_SOUND_EFFECTS
  );
  const bargeInFramesRef = useRef<number>(0);
  const userTurnAccRef = useRef<string>('');
  const assistantTurnAccRef = useRef<string>('');
  const onPersistVoiceTurnRef = useRef(onPersistVoiceTurn);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    voiceStateRef.current = voiceState;
  }, [voiceState]);

  useEffect(() => {
    playbackRateRef.current = sanitizePlaybackRate(voiceSettings.playbackRate);
  }, [voiceSettings.playbackRate]);

  useEffect(() => {
    const vol = clampVoiceVolume(voiceSettings.voiceVolume);
    volumeRef.current = vol;
    outputChainRef.current?.updateParams({ volume: vol });
  }, [voiceSettings.voiceVolume]);

  useEffect(() => {
    const eff = sanitizeVoiceEffect(voiceSettings.voiceEffect ?? DEFAULT_VOICE_EFFECT);
    effectRef.current = eff;
    outputChainRef.current?.updateParams({ effect: eff });
  }, [voiceSettings.voiceEffect]);

  useEffect(() => {
    const pitch = clampVoicePitch(voiceSettings.voicePitch ?? DEFAULT_VOICE_PITCH);
    pitchRef.current = pitch;
    activeSourcesRef.current.forEach((source) => {
      try {
        source.detune.value = pitch * 100;
      } catch {
        // Ignore
      }
    });
  }, [voiceSettings.voicePitch]);

  useEffect(() => {
    const rev = clampVoiceReverb(voiceSettings.voiceReverb ?? DEFAULT_VOICE_REVERB);
    reverbRef.current = rev;
    outputChainRef.current?.updateParams({ reverb: rev });
  }, [voiceSettings.voiceReverb]);

  useEffect(() => {
    soundEffectsRef.current = voiceSettings.voiceSoundEffects ?? DEFAULT_VOICE_SOUND_EFFECTS;
  }, [voiceSettings.voiceSoundEffects]);

  useEffect(() => {
    onPersistVoiceTurnRef.current = onPersistVoiceTurn;
  }, [onPersistVoiceTurn]);

  const stopAllOutputAudio = useCallback(() => {
    activeSourcesRef.current.forEach((source) => {
      try {
        source.stop();
      } catch {
        // Source already ended
      }
    });
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
  }, []);

  const cleanupSession = useCallback(() => {
    stopAllOutputAudio();

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }

    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((track) => track.stop());
      micStreamRef.current = null;
    }

    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }

    if (outputChainRef.current) {
      outputChainRef.current.dispose();
      outputChainRef.current = null;
    }

    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }

    if (wsRef.current) {
      const ws = wsRef.current;
      wsRef.current = null;
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'stop' }));
        }
        ws.close();
      } catch {
        // Ignore
      }
    }
  }, [stopAllOutputAudio]);

  const scheduleOutputPcm = useCallback((base64Pcm: string) => {
    const ctx = outputCtxRef.current;
    const chain = outputChainRef.current;
    if (!ctx || !chain) return;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const float32 = base64Pcm24kToFloat32(base64Pcm);
    if (float32.length === 0) return;

    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.copyToChannel(new Float32Array(float32), 0);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const rate = playbackRateRef.current || 1;
    source.playbackRate.value = rate;
    source.detune.value = pitchRef.current * 100;
    source.connect(chain.input);

    const startTime = Math.max(ctx.currentTime + 0.015, nextStartTimeRef.current);
    nextStartTimeRef.current = startTime + buffer.duration / rate;

    activeSourcesRef.current.add(source);
    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0 && voiceStateRef.current === 'speaking') {
        setVoiceState(isMutedRef.current ? 'muted' : 'listening');
      }
    };

    setVoiceState('speaking');
    source.start(startTime);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        playUiSoundCue('callEnd', {
          enabled: soundEffectsRef.current,
          volume: volumeRef.current,
        });
      }
      cleanupSession();
      setUserCaption('');
      setRavenCaption('');
      setErrorText(null);
      setIsMuted(false);
      return;
    }

    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      playUiSoundCue('callStart', {
        enabled: soundEffectsRef.current,
        volume: volumeRef.current,
      });
    }

    let cancelled = false;
    setVoiceState('connecting');
    setErrorText(null);
    setUserCaption('');
    setRavenCaption('');
    userTurnAccRef.current = '';
    assistantTurnAccRef.current = '';

    const startLiveSession = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('المتصفح الحالي لا يدعم الوصول إلى الميكروفون للمحادثة الصوتية المباشرة.');
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
          },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        micStreamRef.current = stream;

        const createAudioContextSafe = (preferredRate: number) => {
          try {
            return new AudioContext({ sampleRate: preferredRate });
          } catch {
            return new AudioContext();
          }
        };

        const inputCtx = createAudioContextSafe(16000);
        inputCtxRef.current = inputCtx;
        if (inputCtx.state === 'suspended') {
          await inputCtx.resume();
        }

        const outputCtx = createAudioContextSafe(24000);
        outputCtxRef.current = outputCtx;
        if (outputCtx.state === 'suspended') {
          await outputCtx.resume();
        }
        const outputChain = createVoiceEffectChain(outputCtx, outputCtx.destination, {
          effect: effectRef.current,
          pitch: pitchRef.current,
          reverb: reverbRef.current,
          volume: volumeRef.current,
        });
        outputChainRef.current = outputChain;
        nextStartTimeRef.current = outputCtx.currentTime;

        const sourceNode = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        // Keep ScriptProcessor active without feeding mic back to speakers
        const silentGain = inputCtx.createGain();
        silentGain.gain.value = 0;
        sourceNode.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(inputCtx.destination);

        const idToken = await user.getIdToken();
        if (cancelled) return;

        const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${wsProtocol}//${window.location.host}/api/voice-live`);
        wsRef.current = ws;

        ws.onopen = () => {
          if (cancelled) {
            ws.close();
            return;
          }
          ws.send(
            JSON.stringify({
              type: 'start',
              token: idToken,
              tone: voiceSettings.tone,
            })
          );
        };

        ws.onmessage = (event) => {
          if (cancelled) return;
          let msg: {
            type?: string;
            data?: string;
            text?: string;
            message?: string;
          };
          try {
            msg = JSON.parse(String(event.data)) as typeof msg;
          } catch {
            return;
          }

          if (msg.type === 'ready') {
            setVoiceState(isMutedRef.current ? 'muted' : 'listening');
            return;
          }

          if (msg.type === 'inputTranscript' && msg.text) {
            userTurnAccRef.current = `${userTurnAccRef.current} ${msg.text}`.trim();
            setUserCaption(userTurnAccRef.current);
            if (voiceStateRef.current !== 'speaking') {
              setVoiceState('thinking');
            }
            return;
          }

          if (msg.type === 'outputTranscript' && msg.text) {
            assistantTurnAccRef.current = `${assistantTurnAccRef.current} ${msg.text}`.trim();
            setRavenCaption(assistantTurnAccRef.current);
            return;
          }

          if (msg.type === 'audio' && msg.data) {
            scheduleOutputPcm(msg.data);
            return;
          }

          if (msg.type === 'interrupted') {
            stopAllOutputAudio();
            assistantTurnAccRef.current = '';
            setVoiceState(isMutedRef.current ? 'muted' : 'listening');
            return;
          }

          if (msg.type === 'turnComplete') {
            const uText = userTurnAccRef.current.trim();
            const aText = assistantTurnAccRef.current.trim();
            if (uText && aText && onPersistVoiceTurnRef.current) {
              onPersistVoiceTurnRef.current(uText, aText);
            }
            userTurnAccRef.current = '';
            assistantTurnAccRef.current = '';
            if (activeSourcesRef.current.size === 0) {
              setVoiceState(isMutedRef.current ? 'muted' : 'listening');
            }
            return;
          }

          if (msg.type === 'error') {
            stopAllOutputAudio();
            voiceStateRef.current = 'error';
            setErrorText(
              msg.message || 'تعذر مواصلة المحادثة الصوتية المباشرة مع RAVEN مؤقتاً.'
            );
            setVoiceState('error');
          }
        };

        ws.onerror = () => {
          if (!cancelled) {
            voiceStateRef.current = 'error';
            setErrorText('تعذر الاتصال بخدمة المحادثة الصوتية المباشرة حالياً.');
            setVoiceState('error');
          }
        };

        ws.onclose = () => {
          if (!cancelled && voiceStateRef.current !== 'error') {
            voiceStateRef.current = 'error';
            setVoiceState('error');
            setErrorText((prev) => prev || 'انقطع الاتصال بالجلسة الصوتية.');
          }
        };

        processor.onaudioprocess = (audioEvent) => {
          if (cancelled || isMutedRef.current) return;
          if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
          if (voiceStateRef.current === 'connecting' || voiceStateRef.current === 'error') {
            return;
          }

          const channelData = audioEvent.inputBuffer.getChannelData(0);
          const { base64, rms } = float32ToResampledPcm16Base64(
            channelData,
            inputCtx.sampleRate,
            16000
          );

          // Local fast barge-in: if user speaks clearly while RAVEN is talking, stop local playback right away
          if (voiceStateRef.current === 'speaking') {
            if (rms > 0.055) {
              bargeInFramesRef.current += 1;
              if (bargeInFramesRef.current >= 2) {
                stopAllOutputAudio();
                setVoiceState('listening');
                bargeInFramesRef.current = 0;
              }
            } else {
              bargeInFramesRef.current = 0;
            }
          } else {
            bargeInFramesRef.current = 0;
          }

          wsRef.current.send(JSON.stringify({ type: 'audio', data: base64 }));
        };
      } catch (err) {
        if (!cancelled) {
          cleanupSession();
          const errName =
            typeof err === 'object' && err !== null && 'name' in err
              ? String((err as { name: unknown }).name)
              : '';
          let friendlyMsg =
            err instanceof Error
              ? err.message
              : 'تعذر تشغيل الميكروفون أو بدء المحادثة الصوتية.';
          if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
            friendlyMsg =
              'تم رفض إذن الميكروفون. يرجى السماح بالوصول إلى الميكروفون من إعدادات المتصفح ثم الضغط على إعادة الاتصال.';
          } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
            friendlyMsg =
              'لم يتم العثور على ميكروفون متصل بهذا الجهاز. تأكد من توصيل الميكروفون ثم أعد المحاولة.';
          } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
            friendlyMsg =
              'الميكروفون مستخدم حالياً من قِبل تطبيق آخر. أغلقه ثم اضغط إعادة الاتصال.';
          }
          setErrorText(friendlyMsg);
          setVoiceState('error');
        }
      }
    };

    void startLiveSession();

    return () => {
      cancelled = true;
      cleanupSession();
    };
  }, [
    isOpen,
    user,
    voiceSettings.tone,
    sessionNonce,
    cleanupSession,
    scheduleOutputPcm,
    stopAllOutputAudio,
  ]);

  if (!isOpen) return null;

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (nextMuted) {
      if (voiceState !== 'speaking' && voiceState !== 'connecting' && voiceState !== 'error') {
        setVoiceState('muted');
      }
    } else if (voiceState === 'muted') {
      setVoiceState('listening');
    }
  };

  const handleManualInterrupt = () => {
    stopAllOutputAudio();
    assistantTurnAccRef.current = '';
    setVoiceState(isMuted ? 'muted' : 'listening');
  };

  const statusMeta: Record<
    LiveVoiceState,
    { label: string; sublabel: string; ringClass: string }
  > = {
    connecting: {
      label: 'جاري الاتصال بـ RAVEN...',
      sublabel: 'يتم تجهيز قناة المحادثة الصوتية المباشرة',
      ringClass: 'border-blue-500/40 animate-pulse',
    },
    listening: {
      label: 'جاري الاستماع إليك...',
      sublabel: 'تحدث بحرية بالعربية أو اللهجة العراقية — يمكنك المقاطعة في أي لحظة',
      ringClass: 'border-blue-400 shadow-[0_0_40px_-4px_rgba(37,99,235,0.55)]',
    },
    thinking: {
      label: 'RAVEN يفكر...',
      sublabel: 'جاري تجهيز الرد الصوتي',
      ringClass: 'border-sky-400/80 animate-pulse shadow-[0_0_32px_-6px_rgba(56,189,248,0.45)]',
    },
    speaking: {
      label: 'RAVEN يتحدث الآن...',
      sublabel: 'تحدث لمقاطعته أو اضغط زر المقاطعة للاستماع إليك فوراً',
      ringClass: 'border-blue-300 shadow-[0_0_52px_0_rgba(59,130,246,0.7)]',
    },
    muted: {
      label: 'الميكروفون مكتوم',
      sublabel: 'اضغط إلغاء الكتم لمتابعة التحدث مع RAVEN',
      ringClass: 'border-slate-600/60',
    },
    error: {
      label: 'تعذر استمرار الاتصال الصوتي',
      sublabel: 'يرجى التحقق من الميكروفون أو المحاولة مرة أخرى',
      ringClass: 'border-red-500/50',
    },
  };

  const currentStatus = statusMeta[voiceState];

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="raven-voice-modal-title"
      className="fixed inset-0 z-50 bg-[#04070F]/95 backdrop-blur-md flex flex-col justify-between p-4 sm:p-8"
    >
      {/* Top Bar */}
      <div className="w-full max-w-2xl mx-auto flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <RavenLogo size={32} />
          <div>
            <h2 id="raven-voice-modal-title" className="font-display text-base font-bold text-white">
              محادثة صوتية مباشرة · RAVEN
            </h2>
            <p className="text-[11px] text-slate-400">NOVA AI</p>
          </div>
        </div>

        {/* Voice Tone & Speed Quick Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="نبرة صوت RAVEN"
            value={voiceSettings.tone}
            onChange={(e) =>
              onUpdateVoiceSettings({
                ...voiceSettings,
                tone: sanitizeVoiceTone(e.target.value) as VoiceTone,
              })
            }
            className="px-2.5 py-1.5 rounded-xl bg-[#0A1326] border border-[#1B2C52] text-[11px] font-medium text-white outline-none focus:border-violet-500 cursor-pointer"
          >
            {VOICE_TONE_CATALOG.map((item) => (
              <option key={item.id} value={item.id} className="bg-[#0A1326] text-white">
                {item.labelAr}
              </option>
            ))}
          </select>

          <select
            aria-label="سرعة الصوت"
            value={voiceSettings.playbackRate}
            onChange={(e) =>
              onUpdateVoiceSettings({
                ...voiceSettings,
                playbackRate: sanitizePlaybackRate(Number(e.target.value)),
              })
            }
            className="px-2 py-1.5 rounded-xl bg-[#0A1326] border border-[#1B2C52] text-[11px] font-mono-code text-white outline-none focus:border-violet-500 cursor-pointer"
          >
            {PLAYBACK_SPEED_OPTIONS.map((sp) => (
              <option key={sp.value} value={sp.value} className="bg-[#0A1326] text-white">
                {sp.label}
              </option>
            ))}
          </select>

          <label className="flex items-center gap-2 px-2.5 py-1 rounded-xl bg-[#0A1326] border border-[#1B2C52] text-[11px] text-slate-300">
            <Volume2 className="w-3.5 h-3.5 text-violet-400 shrink-0" />
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={Math.round((voiceSettings.voiceVolume ?? 0.9) * 100)}
              onChange={(e) =>
                onUpdateVoiceSettings({
                  ...voiceSettings,
                  voiceVolume: Number(e.target.value) / 100,
                })
              }
              aria-label="مستوى الصوت"
              className="w-16 accent-violet-500 cursor-pointer"
            />
          </label>
        </div>
      </div>

      {/* Center Animated Voice Orb & Live Captions */}
      <div className="w-full max-w-xl mx-auto my-auto flex flex-col items-center text-center space-y-7 py-4">
        <div className="relative flex items-center justify-center">
          {(voiceState === 'listening' || voiceState === 'speaking') && (
            <span
              aria-hidden="true"
              className="absolute w-44 h-44 rounded-full bg-blue-600/15 animate-ping"
            />
          )}
          <div
            className={`relative w-36 h-36 sm:w-40 sm:h-40 rounded-full bg-gradient-to-b from-[#0F2046] to-[#070D1B] border-2 flex flex-col items-center justify-center gap-2 transition-all duration-300 ${currentStatus.ringClass}`}
          >
            {voiceState === 'connecting' || voiceState === 'thinking' ? (
              <Loader2 className="w-10 h-10 text-blue-400 animate-spin" />
            ) : voiceState === 'speaking' ? (
              <div className="flex items-center gap-1.5 h-10" aria-hidden="true">
                {[0, 140, 260, 100, 220].map((delay, i) => (
                  <span
                    key={i}
                    style={{ animationDelay: `${delay}ms` }}
                    className="raven-wave-bar w-1.5 h-8 rounded-full bg-blue-400"
                  />
                ))}
              </div>
            ) : voiceState === 'muted' ? (
              <MicOff className="w-10 h-10 text-slate-400" />
            ) : (
              <AudioLines className="w-10 h-10 text-blue-400" />
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-lg sm:text-xl font-display font-bold text-white flex items-center justify-center gap-2">
            {voiceState === 'speaking' && <Volume2 className="w-5 h-5 text-blue-400" />}
            <span>{currentStatus.label}</span>
          </div>
          <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto leading-relaxed">
            {currentStatus.sublabel}
          </p>
        </div>

        {/* Live Captions */}
        {(userCaption || ravenCaption) && !errorText && (
          <div className="w-full bg-[#091224]/90 border border-[#19294B] rounded-2xl p-4 space-y-3 max-h-48 overflow-y-auto raven-scroll">
            {userCaption && (
              <div dir="ltr" className="w-full flex justify-start">
                <div
                  dir="rtl"
                  className="max-w-[90%] rounded-2xl rounded-tl-sm bg-[#0F2046] border border-[#203B75] px-3.5 py-2 text-right text-xs text-slate-200 leading-relaxed"
                >
                  <span className="font-semibold text-blue-300 ml-1.5">أنت:</span>
                  <span>{userCaption}</span>
                </div>
              </div>
            )}
            {ravenCaption && (
              <div dir="rtl" className="w-full flex justify-start">
                <div
                  dir="rtl"
                  className="max-w-[90%] rounded-2xl rounded-tr-sm bg-[#0B152C] border border-[#1C2F59] px-3.5 py-2.5 text-right text-sm text-white leading-relaxed"
                >
                  <span className="font-display font-bold text-blue-400 ml-1.5">RAVEN:</span>
                  <span>{ravenCaption}</span>
                </div>
              </div>
            )}
          </div>
        )}

        {errorText && (
          <div
            role="alert"
            className="w-full bg-red-950/50 border border-red-800/70 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-right"
          >
            <p className="text-xs sm:text-sm text-red-200 leading-relaxed">{errorText}</p>
            <button
              type="button"
              onClick={() => setSessionNonce((n) => n + 1)}
              className="px-4 py-2 rounded-xl bg-red-600/85 hover:bg-red-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>إعادة الاتصال</span>
            </button>
          </div>
        )}
      </div>

      {/* Bottom Voice Controls */}
      <div className="w-full max-w-md mx-auto flex items-center justify-center gap-3 sm:gap-4">
        <button
          type="button"
          onClick={handleToggleMute}
          disabled={voiceState === 'connecting' || voiceState === 'error'}
          className={`flex-1 min-h-[48px] px-4 py-3 rounded-2xl border text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
            isMuted
              ? 'bg-amber-950/50 border-amber-600/60 text-amber-200 hover:bg-amber-900/50'
              : 'bg-[#0E1832] border-[#213663] text-slate-100 hover:bg-[#16264B]'
          } disabled:opacity-50`}
        >
          {isMuted ? (
            <>
              <MicOff className="w-4 h-4 shrink-0" />
              <span>إلغاء الكتم</span>
            </>
          ) : (
            <>
              <Mic className="w-4 h-4 text-blue-400 shrink-0" />
              <span>كتم الصوت</span>
            </>
          )}
        </button>

        {voiceState === 'speaking' && (
          <button
            type="button"
            onClick={handleManualInterrupt}
            className="min-h-[48px] px-4 py-3 rounded-2xl bg-[#102044] hover:bg-[#172D5E] border border-blue-500/50 text-blue-200 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <Hand className="w-4 h-4 text-blue-400 shrink-0" />
            <span>مقاطعة</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            cleanupSession();
            onClose();
          }}
          className="flex-1 min-h-[48px] px-4 py-3 rounded-2xl bg-red-600/90 hover:bg-red-500 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
        >
          <PhoneOff className="w-4 h-4 shrink-0" />
          <span>إنهاء المحادثة</span>
        </button>
      </div>
    </div>
  );
}
