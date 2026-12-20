import type { VoiceEffect, VoicePlaybackRate, VoiceTone } from '../types/chat';

export interface VoiceToneMeta {
  id: VoiceTone;
  labelAr: string;
  labelEn: string;
  shortLabelAr: string;
  shortLabelEn: string;
  subtitleAr: string;
  subtitleEn: string;
  previewSampleAr: string;
  previewSampleEn: string;
  characterAr: string;
  characterEn: string;
}

export const VOICE_TONE_CATALOG: VoiceToneMeta[] = [
  {
    id: 'calm',
    labelAr: 'هادئ ومتزن',
    labelEn: 'Calm & Balanced',
    shortLabelAr: 'هادئ',
    shortLabelEn: 'Calm',
    subtitleAr: 'نبرة مريحة ومستقرة للشرح والتفكير العميق.',
    subtitleEn: 'Soothing, steady pace ideal for deep thinking.',
    characterAr: 'ناعم',
    characterEn: 'Soft',
    previewSampleAr: 'مرحباً، أنا رايفن من نوفا إيه آي، أساعدك بهدوء ووضوح في كل ما تحتاجه.',
    previewSampleEn: 'Hello, I am RAVEN by NOVA AI, here to assist you calmly and clearly.',
  },
  {
    id: 'formal',
    labelAr: 'رسمي وتنفيذي',
    labelEn: 'Formal Executive',
    shortLabelAr: 'رسمي',
    shortLabelEn: 'Formal',
    subtitleAr: 'نبرة واثقة ومباشرة للتقارير والأعمال والقرارات.',
    subtitleEn: 'Authoritative, articulate tone for business and reports.',
    characterAr: 'عميق',
    characterEn: 'Deep',
    previewSampleAr: 'أهلاً بكم في رايفن من نوفا إيه آي، جاهز لتقديم التحليل والحلول بدقة عالية.',
    previewSampleEn: 'Welcome to RAVEN by NOVA AI, ready to deliver precise executive analysis.',
  },
  {
    id: 'friendly',
    labelAr: 'ودود وقريب',
    labelEn: 'Warm & Friendly',
    shortLabelAr: 'ودود',
    shortLabelEn: 'Friendly',
    subtitleAr: 'نبرة دافئة ومشجعة للحوار اليومي والأفكار السريعة.',
    subtitleEn: 'Approachable and upbeat for everyday conversations.',
    characterAr: 'دافئ',
    characterEn: 'Warm',
    previewSampleAr: 'أهلاً بك! أنا رايفن، يسعدني العمل معك اليوم ومناقشة أفكارك بكل سرور.',
    previewSampleEn: 'Hi there! I am RAVEN, thrilled to explore your ideas with you today.',
  },
  {
    id: 'narrator',
    labelAr: 'راوي واضح',
    labelEn: 'Clear Narrator',
    shortLabelAr: 'راوي',
    shortLabelEn: 'Narrator',
    subtitleAr: 'مخارج حروف نقية ومفصلة مناسبة للتعلم والملخصات.',
    subtitleEn: 'Crisp, articulated delivery built for learning and summaries.',
    characterAr: 'نقي',
    characterEn: 'Crisp',
    previewSampleAr: 'في هذه الجلسة، سأستعرض لك الأفكار الرئيسية بوضوح وتنظيم خطوة بخطوة.',
    previewSampleEn: 'In this session, I will walk you through the key concepts step by step.',
  },
  {
    id: 'energetic',
    labelAr: 'حيوي وحماسي',
    labelEn: 'Energetic & Bold',
    shortLabelAr: 'حيوي',
    shortLabelEn: 'Energetic',
    subtitleAr: 'طاقة عالية وإيقاع ديناميكي للعصف الذهني والتحفيز.',
    subtitleEn: 'Dynamic, motivating energy for brainstorming and momentum.',
    characterAr: 'نشيط',
    characterEn: 'Bold',
    previewSampleAr: 'رائع! هيا ننطلق معاً ونحوّل أفكارك الكبيرة إلى خطة عملية ومبهرة اليوم!',
    previewSampleEn: 'Awesome! Let us turn your big ideas into an exciting action plan right now!',
  },
  {
    id: 'storyteller',
    labelAr: 'سردي دافئ',
    labelEn: 'Storyteller',
    shortLabelAr: 'سردي',
    shortLabelEn: 'Story',
    subtitleAr: 'إيقاع قصصي تعبيري مثالي للقراءة الطويلة والمقالات.',
    subtitleEn: 'Expressive narrative cadence great for long reads and essays.',
    characterAr: 'تعبيري',
    characterEn: 'Expressive',
    previewSampleAr: 'تبدأ كل فكرة عظيمة بسؤال بسيط، ودعني أروي لك التفاصيل بأسلوب شيّق.',
    previewSampleEn: 'Every great idea begins with a quiet question, and a story worth telling.',
  },
  {
    id: 'studio',
    labelAr: 'مذيع بودكاست',
    labelEn: 'Podcast Host',
    shortLabelAr: 'مذيع',
    shortLabelEn: 'Host',
    subtitleAr: 'حضور إذاعي متوازن يشبه استوديوهات البودكاست الاحترافية.',
    subtitleEn: 'Polished broadcast presence inspired by modern studio podcasts.',
    characterAr: 'إذاعي',
    characterEn: 'Broadcast',
    previewSampleAr: 'أهلاً وسهلاً بكم، معكم رايفن من استوديو نوفا إيه آي في جلسة ذكية جديدة.',
    previewSampleEn: 'Welcome back—this is RAVEN coming to you with a fresh perspective today.',
  },
];

export const VOICE_TONE_LABELS_AR: Record<VoiceTone, string> = VOICE_TONE_CATALOG.reduce(
  (acc, item) => {
    acc[item.id] = item.shortLabelAr;
    return acc;
  },
  {} as Record<VoiceTone, string>
);

export const VOICE_TONE_LABELS_EN: Record<VoiceTone, string> = VOICE_TONE_CATALOG.reduce(
  (acc, item) => {
    acc[item.id] = item.shortLabelEn;
    return acc;
  },
  {} as Record<VoiceTone, string>
);

export function getVoiceToneLabel(tone: VoiceTone, lang: 'ar' | 'en' = 'ar'): string {
  return lang === 'en' ? VOICE_TONE_LABELS_EN[tone] || 'Calm' : VOICE_TONE_LABELS_AR[tone] || 'هادئ';
}

export function getVoiceToneMeta(tone: VoiceTone): VoiceToneMeta {
  return VOICE_TONE_CATALOG.find((t) => t.id === tone) ?? VOICE_TONE_CATALOG[0];
}

export interface VoiceEffectPreset {
  id: VoiceEffect;
  labelAr: string;
  labelEn: string;
  subtitleAr: string;
  subtitleEn: string;
}

export const VOICE_EFFECT_PRESETS: VoiceEffectPreset[] = [
  {
    id: 'natural',
    labelAr: 'طبيعي',
    labelEn: 'Natural',
    subtitleAr: 'صوت نقي بدون معالجة إضافية.',
    subtitleEn: 'Clean direct signal with zero coloration.',
  },
  {
    id: 'studio',
    labelAr: 'استوديو واضح',
    labelEn: 'Studio Clarity',
    subtitleAr: 'وضوح عالٍ للمخارج وضغط صوتي ناعم.',
    subtitleEn: 'Crisp vocal presence with gentle leveling.',
  },
  {
    id: 'warm',
    labelAr: 'دافئ',
    labelEn: 'Warm Podcast',
    subtitleAr: 'عمق دافئ مريح لجلسات الاستماع الطويلة.',
    subtitleEn: 'Rich low-mid warmth for long listening.',
  },
  {
    id: 'echo',
    labelAr: 'صدى قاعة',
    labelEn: 'Hall Echo',
    subtitleAr: 'مساحة مكانية هادئة تضيف عمقاً خفيفاً.',
    subtitleEn: 'Subtle filtered room tail for airy depth.',
  },
  {
    id: 'deep',
    labelAr: 'عميق سينمائي',
    labelEn: 'Deep Cinema',
    subtitleAr: 'تعزيز للترددات المنخفضة بطابع فخم.',
    subtitleEn: 'Enhanced low end with smooth high roll-off.',
  },
  {
    id: 'radio',
    labelAr: 'راديو كلاسيكي',
    labelEn: 'Classic Radio',
    subtitleAr: 'طابع إذاعي مركّز في منتصف الترددات.',
    subtitleEn: 'Focused vintage broadcast mid-band filter.',
  },
];

export const PLAYBACK_SPEED_OPTIONS: {
  value: VoicePlaybackRate;
  label: string;
  hintAr: string;
  hintEn: string;
}[] = [
  { value: 0.85, label: '0.85x', hintAr: 'بطيء جداً', hintEn: 'Slower' },
  { value: 0.9, label: '0.9x', hintAr: 'بطيء', hintEn: 'Slow' },
  { value: 1, label: '1.0x', hintAr: 'طبيعي', hintEn: 'Normal' },
  { value: 1.15, label: '1.15x', hintAr: 'سريع', hintEn: 'Fast' },
  { value: 1.25, label: '1.25x', hintAr: 'سريع جداً', hintEn: 'Faster' },
];

export const VALID_VOICE_TONES = new Set<VoiceTone>(VOICE_TONE_CATALOG.map((t) => t.id));
export const VALID_VOICE_EFFECTS = new Set<VoiceEffect>(VOICE_EFFECT_PRESETS.map((e) => e.id));
export const VALID_PLAYBACK_RATES = new Set<VoicePlaybackRate>([0.85, 0.9, 1, 1.15, 1.25]);

export const DEFAULT_VOICE_EFFECT: VoiceEffect = 'natural';
export const DEFAULT_VOICE_PITCH = 0;
export const DEFAULT_VOICE_REVERB = 0;
export const DEFAULT_VOICE_SOUND_EFFECTS = true;

export function sanitizeVoiceTone(raw: unknown): VoiceTone {
  return typeof raw === 'string' && VALID_VOICE_TONES.has(raw as VoiceTone)
    ? (raw as VoiceTone)
    : 'calm';
}

export function sanitizeVoiceEffect(raw: unknown): VoiceEffect {
  return typeof raw === 'string' && VALID_VOICE_EFFECTS.has(raw as VoiceEffect)
    ? (raw as VoiceEffect)
    : DEFAULT_VOICE_EFFECT;
}

export function sanitizePlaybackRate(raw: unknown): VoicePlaybackRate {
  return typeof raw === 'number' && VALID_PLAYBACK_RATES.has(raw as VoicePlaybackRate)
    ? (raw as VoicePlaybackRate)
    : 1;
}

export function clampVoicePitch(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return DEFAULT_VOICE_PITCH;
  return Math.round(Math.min(4, Math.max(-4, raw)) * 2) / 2;
}

export function clampVoiceReverb(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return DEFAULT_VOICE_REVERB;
  return Math.round(Math.min(100, Math.max(0, raw)));
}

export function clampVoiceVolume(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0.9;
  return Math.min(1, Math.max(0, raw));
}

export interface VoiceEffectSettings {
  effect: VoiceEffect;
  pitch: number;
  reverb: number;
  volume: number;
  playbackRate?: number;
}

export interface VoiceEffectChainHandle {
  input: AudioNode;
  updateParams: (next: Partial<VoiceEffectSettings>) => void;
  dispose: () => void;
}

interface EffectDspProfile {
  highPassFreq: number;
  lowShelfFreq: number;
  lowShelfGain: number;
  presenceFreq: number;
  presenceQ: number;
  presenceGain: number;
  highShelfFreq: number;
  highShelfGain: number;
  lowPassFreq: number;
  compThreshold: number;
  compRatio: number;
  compMakeup: number;
  baseReverbWet: number;
}

const EFFECT_DSP_PROFILES: Record<VoiceEffect, EffectDspProfile> = {
  natural: {
    highPassFreq: 20,
    lowShelfFreq: 180,
    lowShelfGain: 0,
    presenceFreq: 3200,
    presenceQ: 1.0,
    presenceGain: 0,
    highShelfFreq: 6500,
    highShelfGain: 0,
    lowPassFreq: 20000,
    compThreshold: -6,
    compRatio: 1,
    compMakeup: 1,
    baseReverbWet: 0,
  },
  studio: {
    highPassFreq: 85,
    lowShelfFreq: 180,
    lowShelfGain: 0.5,
    presenceFreq: 3200,
    presenceQ: 1.15,
    presenceGain: 3.2,
    highShelfFreq: 8500,
    highShelfGain: 1.5,
    lowPassFreq: 18000,
    compThreshold: -22,
    compRatio: 3.2,
    compMakeup: 1.18,
    baseReverbWet: 0,
  },
  warm: {
    highPassFreq: 45,
    lowShelfFreq: 185,
    lowShelfGain: 4.0,
    presenceFreq: 2400,
    presenceQ: 0.9,
    presenceGain: 0.8,
    highShelfFreq: 6000,
    highShelfGain: -2.4,
    lowPassFreq: 12500,
    compThreshold: -20,
    compRatio: 2.2,
    compMakeup: 1.08,
    baseReverbWet: 0.04,
  },
  echo: {
    highPassFreq: 75,
    lowShelfFreq: 200,
    lowShelfGain: 1.2,
    presenceFreq: 3000,
    presenceQ: 1.0,
    presenceGain: 1.0,
    highShelfFreq: 7000,
    highShelfGain: -0.8,
    lowPassFreq: 14000,
    compThreshold: -18,
    compRatio: 2.0,
    compMakeup: 1.06,
    baseReverbWet: 0.24,
  },
  deep: {
    highPassFreq: 32,
    lowShelfFreq: 145,
    lowShelfGain: 5.5,
    presenceFreq: 1800,
    presenceQ: 0.9,
    presenceGain: -1.0,
    highShelfFreq: 5200,
    highShelfGain: -3.2,
    lowPassFreq: 9000,
    compThreshold: -20,
    compRatio: 2.8,
    compMakeup: 1.12,
    baseReverbWet: 0.06,
  },
  radio: {
    highPassFreq: 290,
    lowShelfFreq: 320,
    lowShelfGain: -2.0,
    presenceFreq: 2000,
    presenceQ: 1.35,
    presenceGain: 4.2,
    highShelfFreq: 3800,
    highShelfGain: -4.5,
    lowPassFreq: 4200,
    compThreshold: -26,
    compRatio: 5.5,
    compMakeup: 1.32,
    baseReverbWet: 0.02,
  },
};

function createImpulseResponseBuffer(
  ctx: BaseAudioContext,
  durationSec = 1.35,
  decay = 2.8
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const channelData = buffer.getChannelData(ch);
    let seed = ch === 0 ? 1337 : 7331;
    let prev = 0;
    for (let i = 0; i < length; i++) {
      // Deterministic lightweight LCG noise so IR stays smooth & reproducible
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const white = (seed / 0xffffffff) * 2 - 1;
      // Gentle one-pole low-pass for warm room acoustics
      prev = prev * 0.62 + white * 0.38;
      const env = Math.pow(1 - i / length, decay);
      channelData[i] = prev * env * 0.85;
    }
  }
  return buffer;
}

const irBufferCache = new WeakMap<BaseAudioContext, AudioBuffer>();

function getSharedImpulseResponse(ctx: BaseAudioContext): AudioBuffer {
  const cached = irBufferCache.get(ctx);
  if (cached) return cached;
  const created = createImpulseResponseBuffer(ctx);
  irBufferCache.set(ctx, created);
  return created;
}

export function createVoiceEffectChain(
  ctx: AudioContext,
  destination: AudioNode,
  initial: VoiceEffectSettings
): VoiceEffectChainHandle {
  const highPass = ctx.createBiquadFilter();
  highPass.type = 'highpass';

  const lowShelf = ctx.createBiquadFilter();
  lowShelf.type = 'lowshelf';

  const presence = ctx.createBiquadFilter();
  presence.type = 'peaking';

  const highShelf = ctx.createBiquadFilter();
  highShelf.type = 'highshelf';

  const lowPass = ctx.createBiquadFilter();
  lowPass.type = 'lowpass';

  const compressor = ctx.createDynamicsCompressor();
  compressor.attack.value = 0.008;
  compressor.release.value = 0.14;
  compressor.knee.value = 18;

  const makeupGain = ctx.createGain();
  const dryGain = ctx.createGain();
  const wetGain = ctx.createGain();

  const convolver = ctx.createConvolver();
  convolver.buffer = getSharedImpulseResponse(ctx);

  const wetFilter = ctx.createBiquadFilter();
  wetFilter.type = 'lowpass';
  wetFilter.frequency.value = 4800;

  const outputGain = ctx.createGain();

  // Wire serial EQ -> compressor -> makeup -> parallel dry/wet reverb -> outputGain -> destination
  highPass.connect(lowShelf);
  lowShelf.connect(presence);
  presence.connect(highShelf);
  highShelf.connect(lowPass);
  lowPass.connect(compressor);
  compressor.connect(makeupGain);

  makeupGain.connect(dryGain);
  makeupGain.connect(convolver);
  convolver.connect(wetFilter);
  wetFilter.connect(wetGain);

  dryGain.connect(outputGain);
  wetGain.connect(outputGain);
  outputGain.connect(destination);

  let currentEffect: VoiceEffect = sanitizeVoiceEffect(initial.effect);
  let currentReverb = clampVoiceReverb(initial.reverb);
  let currentVolume = clampVoiceVolume(initial.volume);

  const applyParams = (smooth: boolean) => {
    const profile = EFFECT_DSP_PROFILES[currentEffect] ?? EFFECT_DSP_PROFILES.natural;
    const now = ctx.currentTime;
    const tc = smooth ? 0.035 : 0.005;

    highPass.frequency.setTargetAtTime(profile.highPassFreq, now, tc);
    lowShelf.frequency.setTargetAtTime(profile.lowShelfFreq, now, tc);
    lowShelf.gain.setTargetAtTime(profile.lowShelfGain, now, tc);

    presence.frequency.setTargetAtTime(profile.presenceFreq, now, tc);
    presence.Q.setTargetAtTime(profile.presenceQ, now, tc);
    presence.gain.setTargetAtTime(profile.presenceGain, now, tc);

    highShelf.frequency.setTargetAtTime(profile.highShelfFreq, now, tc);
    highShelf.gain.setTargetAtTime(profile.highShelfGain, now, tc);

    lowPass.frequency.setTargetAtTime(profile.lowPassFreq, now, tc);

    compressor.threshold.setTargetAtTime(profile.compThreshold, now, tc);
    compressor.ratio.setTargetAtTime(profile.compRatio, now, tc);
    makeupGain.gain.setTargetAtTime(profile.compMakeup, now, tc);

    const sliderWet = (currentReverb / 100) * 0.48;
    const wet = Math.min(0.62, Math.max(profile.baseReverbWet, sliderWet) + (profile.baseReverbWet > 0 && currentReverb > 0 ? sliderWet * 0.35 : 0));
    const dry = Math.max(0.55, 1 - wet * 0.42);

    dryGain.gain.setTargetAtTime(dry, now, tc);
    wetGain.gain.setTargetAtTime(wet, now, tc);
    outputGain.gain.setTargetAtTime(currentVolume, now, tc);
  };

  applyParams(false);

  return {
    input: highPass,
    updateParams(next: Partial<VoiceEffectSettings>) {
      if (next.effect !== undefined) currentEffect = sanitizeVoiceEffect(next.effect);
      if (next.reverb !== undefined) currentReverb = clampVoiceReverb(next.reverb);
      if (next.volume !== undefined) currentVolume = clampVoiceVolume(next.volume);
      applyParams(true);
    },
    dispose() {
      try {
        highPass.disconnect();
        lowShelf.disconnect();
        presence.disconnect();
        highShelf.disconnect();
        lowPass.disconnect();
        compressor.disconnect();
        makeupGain.disconnect();
        dryGain.disconnect();
        convolver.disconnect();
        wetFilter.disconnect();
        wetGain.disconnect();
        outputGain.disconnect();
      } catch {
        // Already disconnected
      }
    },
  };
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const cleaned = base64.includes(',') ? base64.slice(base64.indexOf(',') + 1) : base64;
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export interface PlaybackHandle {
  stop: () => void;
  updateParams: (next: Partial<VoiceEffectSettings>) => void;
}

export async function playBase64AudioWithEffects(params: {
  audioBase64: string;
  mimeType?: string;
  settings: VoiceEffectSettings;
  onEnded?: () => void;
  onError?: () => void;
}): Promise<PlaybackHandle> {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  if (ctx.state === 'suspended') {
    await ctx.resume().catch(() => {});
  }

  let audioBuffer: AudioBuffer;
  try {
    const rawBuf = base64ToArrayBuffer(params.audioBase64);
    audioBuffer = await ctx.decodeAudioData(rawBuf);
  } catch {
    void ctx.close().catch(() => {});
    params.onError?.();
    throw new Error('DECODE_AUDIO_FAILED');
  }

  const source = ctx.createBufferSource();
  source.buffer = audioBuffer;
  source.playbackRate.value = sanitizePlaybackRate(params.settings.playbackRate ?? 1);
  source.detune.value = clampVoicePitch(params.settings.pitch) * 100;

  const chain = createVoiceEffectChain(ctx, ctx.destination, params.settings);
  source.connect(chain.input);

  let stopped = false;
  const cleanup = () => {
    if (stopped) return;
    stopped = true;
    try {
      source.stop();
    } catch {
      // Already stopped
    }
    try {
      source.disconnect();
    } catch {
      // Ignore
    }
    chain.dispose();
    void ctx.close().catch(() => {});
  };

  source.onended = () => {
    const wasManual = stopped;
    cleanup();
    if (!wasManual) {
      params.onEnded?.();
    }
  };

  source.start(0);

  return {
    stop: cleanup,
    updateParams(next: Partial<VoiceEffectSettings>) {
      if (stopped) return;
      const now = ctx.currentTime;
      if (next.playbackRate !== undefined) {
        source.playbackRate.setTargetAtTime(sanitizePlaybackRate(next.playbackRate), now, 0.03);
      }
      if (next.pitch !== undefined) {
        source.detune.setTargetAtTime(clampVoicePitch(next.pitch) * 100, now, 0.03);
      }
      chain.updateParams(next);
    },
  };
}

export type UiSoundCueKind = 'send' | 'receive' | 'callStart' | 'callEnd' | 'test';

let sharedCueCtx: AudioContext | null = null;

function getCueAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedCueCtx || sharedCueCtx.state === 'closed') {
    sharedCueCtx = new AudioCtx();
  }
  if (sharedCueCtx.state === 'suspended') {
    void sharedCueCtx.resume().catch(() => {});
  }
  return sharedCueCtx;
}

export function playUiSoundCue(
  kind: UiSoundCueKind,
  options: {
    volume?: number;
    enabled?: boolean;
    effect?: VoiceEffect;
    pitch?: number;
    reverb?: number;
  } = {}
): void {
  if (options.enabled === false) return;
  const ctx = getCueAudioContext();
  if (!ctx) return;

  const baseVol = clampVoiceVolume(options.volume ?? 0.9);
  if (baseVol <= 0.01) return;

  const now = ctx.currentTime;
  const masterLevel = kind === 'test' ? Math.max(0.18, baseVol * 0.28) : baseVol * 0.14;

  const useChain = kind === 'test';
  const chain = useChain
    ? createVoiceEffectChain(ctx, ctx.destination, {
        effect: sanitizeVoiceEffect(options.effect),
        pitch: clampVoicePitch(options.pitch),
        reverb: clampVoiceReverb(options.reverb),
        volume: masterLevel,
      })
    : null;

  const target: AudioNode = chain ? chain.input : ctx.destination;
  const pitchFactor = useChain ? Math.pow(2, clampVoicePitch(options.pitch) / 12) : 1;

  const playTone = (
    freq: number,
    startOffset: number,
    duration: number,
    type: OscillatorType,
    peakGain: number
  ) => {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq * pitchFactor, now + startOffset);
    env.gain.setValueAtTime(0.0001, now + startOffset);
    env.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
    osc.connect(env);
    env.connect(target);
    osc.start(now + startOffset);
    osc.stop(now + startOffset + duration + 0.02);
  };

  if (kind === 'send') {
    playTone(520, 0, 0.11, 'sine', masterLevel * 0.7);
    playTone(760, 0.045, 0.14, 'triangle', masterLevel * 0.45);
  } else if (kind === 'receive') {
    playTone(620, 0, 0.14, 'sine', masterLevel * 0.65);
    playTone(930, 0.07, 0.22, 'sine', masterLevel * 0.55);
  } else if (kind === 'callStart') {
    playTone(440, 0, 0.16, 'sine', masterLevel * 0.7);
    playTone(554.37, 0.09, 0.18, 'sine', masterLevel * 0.65);
    playTone(659.25, 0.18, 0.28, 'triangle', masterLevel * 0.55);
  } else if (kind === 'callEnd') {
    playTone(587.33, 0, 0.14, 'sine', masterLevel * 0.65);
    playTone(392, 0.1, 0.24, 'sine', masterLevel * 0.55);
  } else if (kind === 'test') {
    // Rich harmonic vocal-range chord so EQ / reverb / radio / deep / pitch differences are immediately audible
    playTone(220, 0, 0.55, 'sawtooth', 0.28);
    playTone(330, 0.12, 0.55, 'triangle', 0.42);
    playTone(440, 0.26, 0.6, 'sine', 0.48);
    playTone(659.25, 0.4, 0.68, 'triangle', 0.32);
  }

  if (chain) {
    const cleanupDelayMs = Math.round((1.2 + (clampVoiceReverb(options.reverb) / 100) * 1.4) * 1000);
    window.setTimeout(() => chain.dispose(), cleanupDelayMs);
  }
}
