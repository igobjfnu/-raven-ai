import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Brain,
  Check,
  Loader2,
  Palette,
  RotateCcw,
  Shield,
  Sliders,
  Sparkles,
  Trash2,
  UserCircle,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  DEFAULT_VOICE_EFFECT,
  DEFAULT_VOICE_PITCH,
  DEFAULT_VOICE_REVERB,
  DEFAULT_VOICE_SOUND_EFFECTS,
  PLAYBACK_SPEED_OPTIONS,
  playBase64AudioWithEffects,
  playUiSoundCue,
  type PlaybackHandle,
  VOICE_EFFECT_PRESETS,
  VOICE_TONE_CATALOG,
} from '../lib/audioEffects';
import {
  ACCENT_GLOW_OPTIONS,
  ACCENT_PRESETS,
  DEFAULT_CUSTOM_ACCENT_HEX,
  DEFAULT_SECONDARY_HEX,
  getAccentResetFields,
  isValidHexColor,
  resolveAccentConfig,
  SECONDARY_SWATCHES,
} from '../lib/themeAccent';
import type {
  AccentColor,
  AccentGlow,
  AppLanguage,
  AssistantPersona,
  PreferredDialect,
  ResponseLength,
  ResponseTone,
  ThemeMode,
  UserPreferences,
  VoiceTone,
} from '../types/chat';
import { RavenLogo } from './RavenLogo';

type SettingsTab = 'appearance' | 'persona' | 'voice' | 'memory' | 'privacy';

interface SettingsModalProps {
  isOpen: boolean;
  preferences: UserPreferences;
  userEmail: string;
  userDisplayName: string;
  conversationCount: number;
  onUpdatePreferences: (next: UserPreferences) => void;
  onPreviewTone: (tone: VoiceTone) => Promise<{ audioBase64: string; mimeType: string }>;
  onOpenMemoryManager: () => void;
  onClearAllConversations: () => Promise<void>;
  onDeleteAccountAndData: () => Promise<'DELETED' | 'REAUTH_REQUIRED'>;
  onClose: () => void;
}

function formatPitchLabel(pitch: number): string {
  if (pitch === 0) return '0';
  return pitch > 0 ? `+${pitch.toFixed(pitch % 1 === 0 ? 0 : 1)}` : `${pitch.toFixed(pitch % 1 === 0 ? 0 : 1)}`;
}

function SwitchRow({
  title,
  description,
  checked,
  onToggle,
}: {
  title: string;
  description: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="py-3 border-t border-[#15223D] first:border-t-0 first:pt-0 flex items-center justify-between gap-4">
      <div className="space-y-0.5">
        <div className="text-xs sm:text-sm font-semibold text-white">{title}</div>
        <p className="text-[11px] sm:text-xs text-slate-400 leading-relaxed">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={onToggle}
        className={`relative flex items-center w-11 h-6 rounded-full transition-colors shrink-0 ${
          checked ? 'bg-violet-600' : 'bg-[#172544]'
        }`}
      >
        <span
          className={`block w-4 h-4 rounded-full bg-white transition-transform ${
            checked ? '-translate-x-6' : '-translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

export function SettingsModal({
  isOpen,
  preferences,
  userEmail,
  userDisplayName,
  conversationCount,
  onUpdatePreferences,
  onPreviewTone,
  onOpenMemoryManager,
  onClearAllConversations,
  onDeleteAccountAndData,
  onClose,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('appearance');
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [privacyNotice, setPrivacyNotice] = useState<string | null>(null);
  const [hexDraft, setHexDraft] = useState<string>(
    preferences.customAccentHex || DEFAULT_CUSTOM_ACCENT_HEX
  );
  const [hexError, setHexError] = useState<boolean>(false);
  const previewHandleRef = useRef<PlaybackHandle | null>(null);

  const isEn = preferences.appLanguage === 'en';
  const resolvedAccent = resolveAccentConfig(preferences);
  const currentVoiceEffect = preferences.voiceEffect ?? DEFAULT_VOICE_EFFECT;
  const currentVoicePitch = preferences.voicePitch ?? DEFAULT_VOICE_PITCH;
  const currentVoiceReverb = preferences.voiceReverb ?? DEFAULT_VOICE_REVERB;
  const currentSoundEffects = preferences.voiceSoundEffects ?? DEFAULT_VOICE_SOUND_EFFECTS;

  const isCustomAccentModified =
    preferences.accentColor !== 'violet' ||
    (preferences.customSecondaryHex && preferences.customSecondaryHex !== DEFAULT_SECONDARY_HEX) ||
    (preferences.accentIntensity ?? 100) !== 100 ||
    (preferences.accentGlow ?? 'balanced') !== 'balanced';

  const isVoiceModified =
    preferences.voiceTone !== 'calm' ||
    currentVoiceEffect !== DEFAULT_VOICE_EFFECT ||
    currentVoicePitch !== DEFAULT_VOICE_PITCH ||
    currentVoiceReverb !== DEFAULT_VOICE_REVERB ||
    currentSoundEffects !== DEFAULT_VOICE_SOUND_EFFECTS ||
    preferences.playbackRate !== 1 ||
    Math.abs(preferences.voiceVolume - 0.9) > 0.01;

  useEffect(() => {
    setHexDraft(resolvedAccent.baseHex);
    setHexError(false);
  }, [resolvedAccent.baseHex]);

  useEffect(() => {
    if (previewHandleRef.current) {
      previewHandleRef.current.updateParams({
        effect: currentVoiceEffect,
        pitch: currentVoicePitch,
        reverb: currentVoiceReverb,
        volume: preferences.voiceVolume,
        playbackRate: preferences.playbackRate,
      });
    }
  }, [
    currentVoiceEffect,
    currentVoicePitch,
    currentVoiceReverb,
    preferences.voiceVolume,
    preferences.playbackRate,
  ]);

  useEffect(() => {
    if (!isOpen && previewHandleRef.current) {
      previewHandleRef.current.stop();
      previewHandleRef.current = null;
      setIsPreviewPlaying(false);
    }
    if (!isOpen) {
      setConfirmClearAll(false);
      setConfirmDeleteAccount(false);
      setPrivacyNotice(null);
    }
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const stopPreview = () => {
    if (previewHandleRef.current) {
      previewHandleRef.current.stop();
      previewHandleRef.current = null;
    }
    setIsPreviewPlaying(false);
  };

  const handleTestEffect = () => {
    playUiSoundCue('test', {
      enabled: true,
      volume: preferences.voiceVolume,
      effect: currentVoiceEffect,
      pitch: currentVoicePitch,
      reverb: currentVoiceReverb,
    });
  };

  const handleResetVoiceSettings = () => {
    stopPreview();
    onUpdatePreferences({
      ...preferences,
      voiceTone: 'calm',
      voiceEffect: DEFAULT_VOICE_EFFECT,
      voicePitch: DEFAULT_VOICE_PITCH,
      voiceReverb: DEFAULT_VOICE_REVERB,
      voiceSoundEffects: DEFAULT_VOICE_SOUND_EFFECTS,
      playbackRate: 1,
      voiceVolume: 0.9,
    });
  };

  const handlePreview = async () => {
    if (isPreviewPlaying) {
      stopPreview();
      return;
    }
    setPreviewError(null);
    setIsPreviewLoading(true);
    try {
      const { audioBase64, mimeType } = await onPreviewTone(preferences.voiceTone);
      const handle = await playBase64AudioWithEffects({
        audioBase64,
        mimeType,
        settings: {
          effect: currentVoiceEffect,
          pitch: currentVoicePitch,
          reverb: currentVoiceReverb,
          volume: preferences.voiceVolume,
          playbackRate: preferences.playbackRate,
        },
        onEnded: () => {
          previewHandleRef.current = null;
          setIsPreviewPlaying(false);
        },
        onError: () => {
          previewHandleRef.current = null;
          setIsPreviewPlaying(false);
          setPreviewError(
            isEn ? 'Could not play audio preview.' : 'تعذر تشغيل المعاينة الصوتية.'
          );
        },
      });
      previewHandleRef.current = handle;
      setIsPreviewPlaying(true);
    } catch (err) {
      setPreviewError(
        err instanceof Error
          ? err.message
          : isEn
          ? 'Could not generate voice preview right now.'
          : 'تعذر توليد المعاينة الصوتية حالياً.'
      );
      setIsPreviewPlaying(false);
    } finally {
      setIsPreviewLoading(false);
    }
  };

  const TABS: { id: SettingsTab; label: string; icon: typeof Palette }[] = [
    { id: 'appearance', label: 'المظهر واللغة', icon: Palette },
    { id: 'persona', label: 'الشخصية والأسلوب', icon: UserCircle },
    { id: 'voice', label: 'الصوت والمحادثة', icon: Volume2 },
    { id: 'memory', label: 'الملفات والذاكرة', icon: Brain },
    { id: 'privacy', label: 'الحساب والخصوصية', icon: Shield },
  ];

  const handleSelectPreset = (presetId: Exclude<AccentColor, 'custom'>) => {
    const preset = ACCENT_PRESETS.find((p) => p.id === presetId);
    onUpdatePreferences({
      ...preferences,
      accentColor: presetId,
      customAccentHex: preset?.hex ?? DEFAULT_CUSTOM_ACCENT_HEX,
    });
  };

  const handlePrimaryColorChange = (rawHex: string) => {
    setHexDraft(rawHex.toUpperCase());
    if (isValidHexColor(rawHex)) {
      setHexError(false);
      onUpdatePreferences({
        ...preferences,
        accentColor: 'custom',
        customAccentHex: rawHex.toUpperCase(),
      });
    } else {
      setHexError(true);
    }
  };

  const handleHexInputChange = (value: string) => {
    const formatted = value.startsWith('#') ? value : `#${value}`;
    const cleaned = formatted.slice(0, 7).toUpperCase();
    const cleanedLength = cleaned.length;
    setHexDraft(cleaned);
    if (isValidHexColor(cleaned)) {
      setHexError(false);
      onUpdatePreferences({
        ...preferences,
        accentColor: 'custom',
        customAccentHex: cleaned,
      });
    } else {
      setHexError(cleanedLength > 1);
    }
  };

  const handleSecondaryChange = (hex: string) => {
    onUpdatePreferences({
      ...preferences,
      customSecondaryHex: hex === 'auto' ? 'auto' : hex.toUpperCase(),
    });
  };

  const handleResetAccent = () => {
    onUpdatePreferences({
      ...preferences,
      ...getAccentResetFields(),
    });
  };

  return (
    <div
      dir={isEn ? 'ltr' : 'rtl'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="raven-settings-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-[#091122] border border-[#1E3159] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#162442] flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 id="raven-settings-title" className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Sliders className="w-4 h-4 text-violet-400" />
              <span>إعدادات RAVEN الشاملة</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              تخصيص المظهر، شخصية المساعد، الصوت، الذاكرة، والخصوصية
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الإعدادات"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-[#132242]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 py-2.5 border-b border-[#14203B] bg-[#070D1B] flex items-center gap-1.5 overflow-x-auto raven-scroll shrink-0">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-violet-600 text-white'
                    : 'bg-[#0C1529] text-slate-400 hover:text-white border border-[#192848]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-5 overflow-y-auto raven-scroll flex-1">
          {activeTab === 'appearance' && (
            <div className="space-y-5">
              <div className="space-y-2">
                <label className="text-xs sm:text-sm font-semibold text-white block">لغة الواجهة</label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'ar', label: 'العربية (RTL)' },
                      { id: 'en', label: 'English (LTR)' },
                    ] as { id: AppLanguage; label: string }[]
                  ).map((lang) => (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => onUpdatePreferences({ ...preferences, appLanguage: lang.id })}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-semibold transition-colors ${
                        preferences.appLanguage === lang.id
                          ? 'bg-violet-600/20 border-violet-500 text-white'
                          : 'bg-[#060B16] border-[#1A2B4F] text-slate-400 hover:text-white'
                      }`}
                    >
                      {lang.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-[#15223D]">
                <label className="text-xs sm:text-sm font-semibold text-white block">المظهر العام</label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'dark', label: 'الوضع الداكن الفخم (افتراضي)' },
                      { id: 'light', label: 'الوضع الفاتح' },
                    ] as { id: ThemeMode; label: string }[]
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onUpdatePreferences({ ...preferences, theme: t.id })}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-semibold transition-colors ${
                        preferences.theme === t.id
                          ? 'bg-violet-600/20 border-violet-500 text-white'
                          : 'bg-[#060B16] border-[#1A2B4F] text-slate-400 hover:text-white'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-4 pt-3 border-t border-[#15223D]">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <label className="text-xs sm:text-sm font-semibold text-white block">
                      {isEn ? 'Accent Color & Theme Studio' : 'استوديو اللون المميز والمظهر'}
                    </label>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {isEn
                        ? 'Changes apply live across buttons, focus states, logo, and ambient glow.'
                        : 'تُطبّق التعديلات فوراً على الأزرار، الإطارات النشطة، الشعار، والتوهج المحيط.'}
                    </p>
                  </div>
                  {isCustomAccentModified && (
                    <button
                      type="button"
                      onClick={handleResetAccent}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-slate-300 hover:text-white hover:bg-[#132242] transition-colors whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Reset' : 'استعادة الافتراضي'}</span>
                    </button>
                  )}
                </div>

                {/* Live Theme Preview Strip */}
                <div
                  className="rounded-xl border border-[#1B2C4F] bg-[#060B16] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 overflow-hidden relative"
                  style={{
                    backgroundImage: `radial-gradient(ellipse 70% 90% at ${
                      isEn ? '0%' : '100%'
                    } 0%, rgba(var(--raven-accent-rgb), var(--raven-glow-opacity)), transparent 75%)`,
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <RavenLogo size={38} animated={resolvedAccent.glow !== 'off'} className="shrink-0" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs sm:text-sm font-bold text-white truncate">
                          {isEn ? 'Live Theme Preview' : 'معاينة فورية للمظهر'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-0.5 tabular-nums">
                        <span dir="ltr">{resolvedAccent.baseHex}</span>
                        <span aria-hidden="true">·</span>
                        <span dir="ltr">
                          {isEn ? 'Contrast' : 'التباين'} {resolvedAccent.contrastRatio.toFixed(1)}:1
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-violet-300 font-medium">
                          {resolvedAccent.contrastGrade}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className="inline-flex items-center px-3 py-1.5 rounded-lg text-[11px] font-semibold border border-violet-500/45 bg-violet-600/20 text-violet-200 whitespace-nowrap"
                    >
                      {isEn ? 'Active Link' : 'عنصر نشط'}
                    </span>
                    <span
                      className="inline-flex items-center px-3.5 py-1.5 rounded-lg text-[11px] font-semibold bg-violet-600 whitespace-nowrap"
                      style={{ color: 'var(--raven-on-accent)' }}
                    >
                      {isEn ? 'Primary Button' : 'زر أساسي'}
                    </span>
                  </div>
                </div>

                {/* Preset Swatches */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {ACCENT_PRESETS.map((preset) => {
                    const selected = preferences.accentColor === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectPreset(preset.id)}
                        aria-pressed={selected}
                        className={`group flex items-center gap-2.5 p-2.5 rounded-xl border text-start transition-colors min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${
                          selected
                            ? 'bg-violet-600/20 border-violet-500 text-white'
                            : 'bg-[#060B16] border-[#1A2B4F] text-slate-300 hover:border-[#2C457A] hover:text-white'
                        }`}
                      >
                        <span
                          className="w-6 h-6 rounded-full shrink-0 flex items-center justify-center border border-white/15"
                          style={{
                            background: `linear-gradient(135deg, ${preset.hex}, ${preset.secondaryHex})`,
                          }}
                        >
                          {selected && <Check className="w-3.5 h-3.5 text-white drop-shadow" />}
                        </span>
                        <span className="text-xs font-medium truncate">
                          {isEn ? preset.labelEn : preset.labelAr}
                        </span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() =>
                      onUpdatePreferences({
                        ...preferences,
                        accentColor: 'custom',
                        customAccentHex: resolvedAccent.baseHex,
                      })
                    }
                    aria-pressed={preferences.accentColor === 'custom'}
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-start transition-colors min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${
                      preferences.accentColor === 'custom'
                        ? 'bg-violet-600/20 border-violet-500 text-white'
                        : 'bg-[#060B16] border-[#1A2B4F] text-slate-300 hover:border-[#2C457A] hover:text-white'
                    }`}
                  >
                    <span
                      className="w-6 h-6 rounded-full shrink-0 flex items-center justify-center border border-white/15"
                      style={{
                        background:
                          preferences.accentColor === 'custom'
                            ? resolvedAccent.baseHex
                            : 'conic-gradient(#7C3AED, #3B82F6, #06B6D4, #10B981, #F59E0B, #E11D48, #7C3AED)',
                      }}
                    >
                      {preferences.accentColor === 'custom' && (
                        <Check className="w-3.5 h-3.5 text-white drop-shadow" />
                      )}
                    </span>
                    <span className="text-xs font-medium truncate">
                      {isEn ? 'Custom Color' : 'لون مخصص'}
                    </span>
                  </button>
                </div>

                {/* Custom Primary Color Picker + Hex Input */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#15223D]">
                  <div className="space-y-2">
                    <label
                      htmlFor="raven-custom-hex"
                      className="text-xs font-semibold text-white block"
                    >
                      {isEn ? 'Custom Primary Color (HEX)' : 'اللون الأساسي المخصص (HEX)'}
                    </label>
                    <div className="flex items-center gap-2.5">
                      <label className="relative w-11 h-10 rounded-xl overflow-hidden border border-[#243A68] shrink-0 cursor-pointer">
                        <input
                          type="color"
                          aria-label={isEn ? 'Pick primary accent color' : 'اختر اللون الأساسي المخصص'}
                          value={resolvedAccent.baseHex}
                          onChange={(e) => handlePrimaryColorChange(e.target.value)}
                          className="absolute -inset-2 w-16 h-16 cursor-pointer bg-transparent border-0 p-0"
                        />
                      </label>
                      <input
                        id="raven-custom-hex"
                        type="text"
                        dir="ltr"
                        maxLength={7}
                        value={hexDraft}
                        onChange={(e) => handleHexInputChange(e.target.value)}
                        onBlur={() => {
                          if (!isValidHexColor(hexDraft)) {
                            setHexDraft(resolvedAccent.baseHex);
                            setHexError(false);
                          }
                        }}
                        placeholder="#7C3AED"
                        className={`flex-1 bg-[#060B16] border rounded-xl px-3 py-2 text-xs font-mono-code text-white tabular-nums focus:outline-none ${
                          hexError
                            ? 'border-red-500/80 focus:border-red-400'
                            : 'border-[#1A2B4F] focus:border-violet-500'
                        }`}
                      />
                    </div>
                    {hexError && (
                      <p className="text-[11px] text-red-300">
                        {isEn
                          ? 'Enter a valid 6-digit hex code (e.g. #7C3AED).'
                          : 'أدخل رمز لون صالحاً من 6 خانات مثل #7C3AED.'}
                      </p>
                    )}
                  </div>

                  {/* Secondary Gradient Color */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-white">
                        {isEn ? 'Logo & Glow Secondary Tone' : 'اللون الثانوي للشعار والتدرج'}
                      </label>
                      <button
                        type="button"
                        onClick={() => handleSecondaryChange('auto')}
                        className={`text-[11px] font-medium transition-colors whitespace-nowrap ${
                          (preferences.customSecondaryHex ?? 'auto') === 'auto'
                            ? 'text-violet-300'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {isEn ? 'Auto Harmony' : 'تلقائي متناسق'}
                      </button>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap pt-0.5">
                      {SECONDARY_SWATCHES.map((swatch) => {
                        const isSelected =
                          (preferences.customSecondaryHex ?? 'auto').toUpperCase() ===
                          swatch.hex.toUpperCase();
                        return (
                          <button
                            key={swatch.hex}
                            type="button"
                            title={isEn ? swatch.labelEn : swatch.labelAr}
                            aria-label={isEn ? swatch.labelEn : swatch.labelAr}
                            aria-pressed={isSelected}
                            onClick={() => handleSecondaryChange(swatch.hex)}
                            className={`w-8 h-8 rounded-full transition-transform flex items-center justify-center border ${
                              isSelected
                                ? 'border-white scale-110 ring-2 ring-violet-500/50'
                                : 'border-white/15 hover:scale-105'
                            }`}
                            style={{ backgroundColor: swatch.hex }}
                          >
                            {isSelected && <Check className="w-3.5 h-3.5 text-white drop-shadow" />}
                          </button>
                        );
                      })}
                      <label
                        title={isEn ? 'Custom secondary color' : 'لون ثانوي مخصص'}
                        className="relative w-8 h-8 rounded-full overflow-hidden border border-[#2A4273] cursor-pointer shrink-0 flex items-center justify-center"
                        style={{ backgroundColor: resolvedAccent.secondaryHex }}
                      >
                        <input
                          type="color"
                          aria-label={isEn ? 'Pick secondary accent color' : 'اختر اللون الثانوي المخصص'}
                          value={resolvedAccent.secondaryHex}
                          onChange={(e) => handleSecondaryChange(e.target.value)}
                          className="absolute -inset-2 w-12 h-12 cursor-pointer opacity-0"
                        />
                        <Palette className="w-3.5 h-3.5 text-white pointer-events-none drop-shadow" />
                      </label>
                    </div>
                  </div>
                </div>

                {/* Intensity Slider & Ambient Glow Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#15223D]">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="raven-accent-intensity" className="font-semibold text-white">
                        {isEn ? 'Color Saturation' : 'كثافة وتشبع اللون'}
                      </label>
                      <span className="text-violet-300 tabular-nums font-medium">
                        {resolvedAccent.intensity}%
                      </span>
                    </div>
                    <input
                      id="raven-accent-intensity"
                      type="range"
                      min={50}
                      max={130}
                      step={5}
                      value={resolvedAccent.intensity}
                      onChange={(e) =>
                        onUpdatePreferences({
                          ...preferences,
                          accentIntensity: Number(e.target.value),
                        })
                      }
                      className="w-full accent-violet-500"
                    />
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>{isEn ? 'Calm' : 'هادئ'}</span>
                      <span>{isEn ? 'Balanced' : 'قياسي'}</span>
                      <span>{isEn ? 'Vibrant' : 'غني'}</span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-white block">
                      {isEn ? 'Ambient Glow Intensity' : 'شدة التوهج المحيط'}
                    </label>
                    <div className="grid grid-cols-4 gap-1 p-1 bg-[#060B16] border border-[#162442] rounded-xl">
                      {ACCENT_GLOW_OPTIONS.map((option) => {
                        const active = resolvedAccent.glow === option.id;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                              onUpdatePreferences({
                                ...preferences,
                                accentGlow: option.id as AccentGlow,
                              })
                            }
                            className={`py-2 px-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors ${
                              active
                                ? 'bg-violet-600 text-white'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            {isEn ? option.labelEn : option.labelAr}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'persona' && (
            <div className="space-y-5">
              <div className="space-y-2">
                <label className="text-xs sm:text-sm font-semibold text-white block">شخصية المساعد</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'general', label: 'عام شامل' },
                      { id: 'academic', label: 'أكاديمي وعلمي' },
                      { id: 'developer', label: 'مهندس برمجيات' },
                      { id: 'creative', label: 'مبدع وكاتب' },
                      { id: 'executive', label: 'تنفيذي للأعمال' },
                    ] as { id: AssistantPersona; label: string }[]
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onUpdatePreferences({ ...preferences, persona: p.id })}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-medium ${
                        preferences.persona === p.id
                          ? 'bg-violet-600/20 border-violet-500 text-white'
                          : 'bg-[#060B16] border-[#1A2B4F] text-slate-300'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-[#15223D]">
                <label className="text-xs sm:text-sm font-semibold text-white block">أسلوب الإجابة</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'balanced', label: 'متوازن' },
                      { id: 'formal', label: 'رسمي' },
                      { id: 'friendly', label: 'ودود' },
                      { id: 'concise', label: 'مباشر ومختصر' },
                    ] as { id: ResponseTone; label: string }[]
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onUpdatePreferences({ ...preferences, responseTone: t.id })}
                      className={`py-2 px-3 rounded-xl border text-xs font-medium ${
                        preferences.responseTone === t.id
                          ? 'bg-violet-600/20 border-violet-500 text-white'
                          : 'bg-[#060B16] border-[#1A2B4F] text-slate-300'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-[#15223D]">
                <label className="text-xs sm:text-sm font-semibold text-white block">طول الردود الافتراضي</label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'short', label: 'موجز' },
                      { id: 'medium', label: 'متوسط' },
                      { id: 'detailed', label: 'مفصّل' },
                    ] as { id: ResponseLength; label: string }[]
                  ).map((len) => (
                    <button
                      key={len.id}
                      type="button"
                      onClick={() => onUpdatePreferences({ ...preferences, responseLength: len.id })}
                      className={`py-2 px-3 rounded-xl border text-xs font-medium ${
                        preferences.responseLength === len.id
                          ? 'bg-violet-600/20 border-violet-500 text-white'
                          : 'bg-[#060B16] border-[#1A2B4F] text-slate-300'
                      }`}
                    >
                      {len.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-[#15223D]">
                <label className="text-xs sm:text-sm font-semibold text-white block">اللغة واللهجة المفضلة في الرد</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'auto', label: 'تلقائي حسب رسالتك' },
                      { id: 'fusha', label: 'العربية الفصحى' },
                      { id: 'iraqi', label: 'اللهجة العراقية' },
                      { id: 'english', label: 'English' },
                    ] as { id: PreferredDialect; label: string }[]
                  ).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => onUpdatePreferences({ ...preferences, preferredDialect: d.id })}
                      className={`py-2 px-3 rounded-xl border text-xs font-medium ${
                        preferences.preferredDialect === d.id
                          ? 'bg-violet-600/20 border-violet-500 text-white'
                          : 'bg-[#060B16] border-[#1A2B4F] text-slate-300'
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'voice' && (
            <div className="space-y-6">
              {/* Header + Tone Catalog */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label className="text-xs sm:text-sm font-semibold text-white block">
                      {isEn ? 'RAVEN Voice Tone' : 'نبرة صوت RAVEN'}
                    </label>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {isEn
                        ? 'Choose from 7 distinct vocal personas and expressive styles.'
                        : 'اختر من بين 7 نبرات وشخصيات صوتية متميزة للقراءة والمحادثة المباشرة.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {isVoiceModified && (
                      <button
                        type="button"
                        onClick={handleResetVoiceSettings}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0C162B] hover:bg-[#142342] border border-[#1E3159] text-xs font-medium text-slate-300 transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Reset' : 'إعادة الضبط'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handlePreview()}
                      disabled={isPreviewLoading}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0E1A36] hover:bg-[#152852] border border-[#233C73] text-xs font-medium text-violet-200 disabled:opacity-60 transition-colors"
                    >
                      {isPreviewLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-400" />
                      ) : isPreviewPlaying ? (
                        <VolumeX className="w-3.5 h-3.5 text-violet-400" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5 text-violet-400" />
                      )}
                      <span>
                        {isPreviewPlaying
                          ? isEn
                            ? 'Stop Preview'
                            : 'إيقاف المعاينة'
                          : isEn
                          ? 'Preview Tone'
                          : 'معاينة النبرة'}
                      </span>
                    </button>
                  </div>
                </div>

                {previewError && (
                  <div className="bg-red-950/45 border border-red-800/70 rounded-xl px-3.5 py-2 text-xs text-red-200">
                    {previewError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {VOICE_TONE_CATALOG.map((option) => {
                    const active = preferences.voiceTone === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => {
                          stopPreview();
                          onUpdatePreferences({ ...preferences, voiceTone: option.id });
                        }}
                        className={`${
                          isEn ? 'text-left' : 'text-right'
                        } rounded-xl p-3 border transition-colors ${
                          active
                            ? 'bg-[#102044] border-violet-500 text-white'
                            : 'bg-[#0C162B] border-[#192848] hover:border-[#28406E] text-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold">
                            {isEn ? option.labelEn : option.labelAr}
                          </span>
                          <span
                            className={`text-[10px] font-medium ${
                              active ? 'text-violet-300' : 'text-slate-500'
                            }`}
                          >
                            {isEn ? option.characterEn : option.characterAr}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                          {isEn ? option.subtitleEn : option.subtitleAr}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Audio DSP Effect Presets */}
              <div className="space-y-3 pt-4 border-t border-[#15223D]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label className="text-xs sm:text-sm font-semibold text-white block">
                      {isEn ? 'Voice Audio Effects' : 'التأثيرات الصوتية ومعالجة الصوت'}
                    </label>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {isEn
                        ? 'Applied live to voice responses, previews, and live voice calls.'
                        : 'تُطبّق فورياً على القراءة الصوتية والمعاينات والمكالمة الصوتية المباشرة.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleTestEffect}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0C162B] hover:bg-[#142342] border border-[#233C73] text-xs font-medium text-violet-200 transition-colors"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-violet-400" />
                    <span>{isEn ? 'Test Effect' : 'اختبار التأثير'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {VOICE_EFFECT_PRESETS.map((preset) => {
                    const active = currentVoiceEffect === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          onUpdatePreferences({ ...preferences, voiceEffect: preset.id });
                          playUiSoundCue('test', {
                            enabled: true,
                            volume: preferences.voiceVolume,
                            effect: preset.id,
                            pitch: currentVoicePitch,
                            reverb: currentVoiceReverb,
                          });
                        }}
                        className={`${
                          isEn ? 'text-left' : 'text-right'
                        } rounded-xl p-2.5 border transition-colors ${
                          active
                            ? 'bg-[#102044] border-violet-500 text-white'
                            : 'bg-[#0C162B] border-[#192848] hover:border-[#28406E] text-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold">
                            {isEn ? preset.labelEn : preset.labelAr}
                          </span>
                          {active && <Check className="w-3.5 h-3.5 text-violet-400 shrink-0" />}
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                          {isEn ? preset.subtitleEn : preset.subtitleAr}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Fine-tuning sliders: Pitch, Reverb, Speed, Volume */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#15223D]">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">
                      {isEn ? 'Voice Pitch' : 'درجة حدّة الصوت (Pitch)'}
                    </span>
                    <div className="flex items-center gap-2">
                      {currentVoicePitch !== 0 && (
                        <button
                          type="button"
                          onClick={() => onUpdatePreferences({ ...preferences, voicePitch: 0 })}
                          className="text-[10px] text-slate-400 hover:text-white transition-colors"
                        >
                          {isEn ? 'Reset' : 'تصفير'}
                        </button>
                      )}
                      <span dir="ltr" className="text-violet-300 tabular-nums font-medium">
                        {formatPitchLabel(currentVoicePitch)} st
                      </span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={-4}
                    max={4}
                    step={0.5}
                    value={currentVoicePitch}
                    aria-label={isEn ? 'Voice Pitch' : 'درجة حدة الصوت'}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        voicePitch: Number(e.target.value),
                      })
                    }
                    className="w-full accent-violet-500 cursor-pointer"
                  />
                  <div className="flex items-center justify-between text-[10px] text-slate-500">
                    <span>{isEn ? 'Deeper (-4)' : 'أعمق (-4)'}</span>
                    <span>{isEn ? 'Natural' : 'طبيعي'}</span>
                    <span>{isEn ? 'Brighter (+4)' : 'أحدّ (+4)'}</span>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">
                      {isEn ? 'Ambient Reverb' : 'عمق الصدى والمساحة المكانية'}
                    </span>
                    <span dir="ltr" className="text-violet-300 tabular-nums font-medium">
                      {currentVoiceReverb}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={currentVoiceReverb}
                    aria-label={isEn ? 'Ambient Reverb' : 'عمق الصدى والمساحة المكانية'}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        voiceReverb: Number(e.target.value),
                      })
                    }
                    className="w-full accent-violet-500 cursor-pointer"
                  />
                  <div className="flex items-center justify-between text-[10px] text-slate-500">
                    <span>{isEn ? 'Dry' : 'جاف'}</span>
                    <span>{isEn ? 'Room' : 'غرفة'}</span>
                    <span>{isEn ? 'Hall' : 'قاعة'}</span>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold text-white block">
                    {isEn ? 'Playback Speed' : 'سرعة القراءة'}
                  </label>
                  <div className="grid grid-cols-5 gap-1 p-1 bg-[#060B16] border border-[#162442] rounded-xl">
                    {PLAYBACK_SPEED_OPTIONS.map((speed) => (
                      <button
                        key={speed.value}
                        type="button"
                        title={isEn ? speed.hintEn : speed.hintAr}
                        onClick={() =>
                          onUpdatePreferences({ ...preferences, playbackRate: speed.value })
                        }
                        className={`py-1.5 px-1 rounded-lg text-[11px] font-medium tabular-nums transition-colors ${
                          preferences.playbackRate === speed.value
                            ? 'bg-violet-600 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {speed.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">
                      {isEn ? 'Volume' : 'مستوى الصوت'}
                    </span>
                    <span dir="ltr" className="text-violet-300 tabular-nums font-medium">
                      {Math.round(preferences.voiceVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(preferences.voiceVolume * 100)}
                    aria-label={isEn ? 'Volume' : 'مستوى الصوت'}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        voiceVolume: Number(e.target.value) / 100,
                      })
                    }
                    className="w-full accent-violet-500 cursor-pointer"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-[#15223D]">
                <SwitchRow
                  title={isEn ? 'Interactive Sound Effects' : 'مؤثرات صوتية تفاعلية لطيفة'}
                  description={
                    isEn
                      ? 'Play subtle chimes when sending messages, receiving replies, or starting voice calls.'
                      : 'تشغيل نغمات هادئة عند إرسال الرسائل واستلام الردود وبدء المكالمة الصوتية أو إنهائها.'
                  }
                  checked={currentSoundEffects}
                  onToggle={() => {
                    const nextEnabled = !currentSoundEffects;
                    onUpdatePreferences({
                      ...preferences,
                      voiceSoundEffects: nextEnabled,
                    });
                    if (nextEnabled) {
                      playUiSoundCue('receive', {
                        enabled: true,
                        volume: preferences.voiceVolume,
                      });
                    }
                  }}
                />
                <SwitchRow
                  title={isEn ? 'Auto-read New Replies' : 'القراءة التلقائية للردود الجديدة'}
                  description={
                    isEn
                      ? 'Automatically play audio as soon as RAVEN finishes responding.'
                      : 'تشغيل الصوت تلقائياً فور اكتمال إجابة RAVEN'
                  }
                  checked={preferences.autoRead}
                  onToggle={() =>
                    onUpdatePreferences({ ...preferences, autoRead: !preferences.autoRead })
                  }
                />
                <SwitchRow
                  title={isEn ? 'Focused Reading (Zen Mode)' : 'وضع القراءة المركّز (Zen Mode)'}
                  description={
                    isEn
                      ? 'Hide sidebars and center messages for distraction-free reading.'
                      : 'إخفاء القوائم الجانبية وتوسيط الرسائل لقراءة مريحة'
                  }
                  checked={preferences.zenMode}
                  onToggle={() =>
                    onUpdatePreferences({ ...preferences, zenMode: !preferences.zenMode })
                  }
                />
                <SwitchRow
                  title={isEn ? 'Send on Enter' : 'الإرسال بزر Enter'}
                  description={
                    isEn
                      ? 'When disabled, use Ctrl/Cmd + Enter to send and Enter for a new line.'
                      : 'عند التعطيل، يمكنك استخدام Ctrl/Cmd + Enter للإرسال وEnter للسطر الجديد'
                  }
                  checked={preferences.sendOnEnter}
                  onToggle={() =>
                    onUpdatePreferences({ ...preferences, sendOnEnter: !preferences.sendOnEnter })
                  }
                />
                <SwitchRow
                  title={isEn ? 'Animated Thinking Indicator' : 'إظهار مؤشر التفكير المتحرك'}
                  description={
                    isEn
                      ? 'Show the animated RAVEN logo while composing a response.'
                      : 'عرض حركة شعار RAVEN الأنيقة أثناء صياغة الإجابة'
                  }
                  checked={preferences.showThinkingIndicator}
                  onToggle={() =>
                    onUpdatePreferences({
                      ...preferences,
                      showThinkingIndicator: !preferences.showThinkingIndicator,
                    })
                  }
                />
                <SwitchRow
                  title={isEn ? 'Enable Live Web Search by Default' : 'تفعيل بحث الويب المباشر افتراضياً'}
                  description={
                    isEn
                      ? 'Automatically include verified web sources in new conversations.'
                      : 'تضمين مصادر الويب الموثوقة تلقائياً في المحادثات الجديدة'
                  }
                  checked={preferences.enableWebSearchByDefault}
                  onToggle={() =>
                    onUpdatePreferences({
                      ...preferences,
                      enableWebSearchByDefault: !preferences.enableWebSearchByDefault,
                    })
                  }
                />
              </div>
            </div>
          )}

          {activeTab === 'memory' && (
            <div className="space-y-4">
              <SwitchRow
                title="تفعيل الذاكرة الذكية الاختيارية"
                description="استخدام تفضيلاتك والمعلومات المعتمدة في تحسين جودة الردود"
                checked={preferences.memoryEnabled}
                onToggle={() =>
                  onUpdatePreferences({ ...preferences, memoryEnabled: !preferences.memoryEnabled })
                }
              />
              <SwitchRow
                title="ضغط الصور الكبيرة تلقائياً"
                description="تحسين سرعة رفع الصور الكبيرة دون التأثير على وضوح التفاصيل"
                checked={preferences.autoCompressImages}
                onToggle={() =>
                  onUpdatePreferences({
                    ...preferences,
                    autoCompressImages: !preferences.autoCompressImages,
                  })
                }
              />
              <SwitchRow
                title="تلخيص الملفات المرفوعة تلقائياً"
                description="إدراج ملخص سريع عند إرسال المستندات الطويلة"
                checked={preferences.autoSummarizeUploads}
                onToggle={() =>
                  onUpdatePreferences({
                    ...preferences,
                    autoSummarizeUploads: !preferences.autoSummarizeUploads,
                  })
                }
              />
              <SwitchRow
                title="تنبيهات الإجراءات المكتملة"
                description="إشعارات لطيفة داخل التطبيق عند حفظ العناصر أو استكمال التصدير"
                checked={preferences.notificationsEnabled}
                onToggle={() =>
                  onUpdatePreferences({
                    ...preferences,
                    notificationsEnabled: !preferences.notificationsEnabled,
                  })
                }
              />

              <div className="pt-3 border-t border-[#15223D]">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenMemoryManager();
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600/20 hover:bg-violet-600/35 border border-violet-500/45 text-xs font-semibold text-violet-100"
                >
                  <BookOpen className="w-4 h-4 text-violet-300" />
                  <span>فتح إدارة الذاكرة والمشروعات والمكتبة</span>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'privacy' && (
            <div className="space-y-5">
              <div className="bg-[#060B16] border border-[#192848] rounded-xl p-4 space-y-1.5">
                <div className="text-xs font-semibold text-white">{userDisplayName}</div>
                <div className="text-xs text-slate-400" dir="ltr">
                  {userEmail}
                </div>
                <div className="text-[11px] text-violet-300 pt-1">
                  عدد المحادثات المحفوظة في حسابك: {conversationCount}
                </div>
              </div>

              {privacyNotice && (
                <div className="bg-amber-950/45 border border-amber-700/60 rounded-xl p-3 text-xs text-amber-200 leading-relaxed">
                  {privacyNotice}
                </div>
              )}

              <div className="space-y-3 pt-2 border-t border-[#15223D]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs sm:text-sm font-semibold text-white">
                      حذف جميع المحادثات
                    </div>
                    <p className="text-[11px] text-slate-400">
                      يمسح سجل المحادثات مع الإبقاء على حسابك وإعداداتك.
                    </p>
                  </div>
                  {confirmClearAll ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await onClearAllConversations();
                          setConfirmClearAll(false);
                          setPrivacyNotice('تم حذف جميع المحادثات بنجاح.');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold"
                      >
                        تأكيد الحذف
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearAll(false)}
                        className="px-3 py-1.5 rounded-lg bg-[#14223F] text-slate-300 text-xs"
                      >
                        إلغاء
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={conversationCount === 0}
                      onClick={() => setConfirmClearAll(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#101B34] hover:bg-red-950/50 border border-[#223663] hover:border-red-700/60 disabled:opacity-45 text-xs text-red-200"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>مسح المحادثات</span>
                    </button>
                  )}
                </div>

                <div className="pt-3 border-t border-[#15223D] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs sm:text-sm font-semibold text-red-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4" />
                      <span>حذف الحساب وجميع البيانات نهائياً</span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      يمسح حسابك ومحادثاتك ومشروعاتك وذاكرتك ومكتبتك بالكامل ولا يمكن التراجع عنه.
                    </p>
                  </div>
                  {confirmDeleteAccount ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isDeletingAccount}
                        onClick={async () => {
                          setIsDeletingAccount(true);
                          setPrivacyNotice(null);
                          try {
                            const status = await onDeleteAccountAndData();
                            if (status === 'REAUTH_REQUIRED') {
                              setPrivacyNotice(
                                'تم حذف بياناتك من قاعدة البيانات، ولإتمام حذف الحساب النهائي يرجى إعادة تسجيل الدخول ثم الضغط على حذف الحساب مباشرة.'
                              );
                            }
                          } catch {
                            setPrivacyNotice('تعذر إتمام حذف الحساب حالياً. يرجى المحاولة مجدداً.');
                          } finally {
                            setIsDeletingAccount(false);
                            setConfirmDeleteAccount(false);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold"
                      >
                        {isDeletingAccount ? 'جاري الحذف...' : 'تأكيد نهائي'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteAccount(false)}
                        className="px-3 py-1.5 rounded-lg bg-[#14223F] text-slate-300 text-xs"
                      >
                        إلغاء
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAccount(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-950/45 hover:bg-red-900/60 border border-red-800/70 text-xs font-semibold text-red-200 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف الحساب</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#162442] bg-[#070D1B] flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold transition-colors"
          >
            حفظ وإغلاق
          </button>
        </div>
      </div>
    </div>
  );
}
