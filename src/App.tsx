import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { AuthScreen } from './components/AuthScreen';
import { ChatViewport, type ComposerDraftSeed } from './components/ChatViewport';
import { CodeLabView } from './components/CodeLabView';
import { DataLabView } from './components/DataLabView';
import { DocumentStudioView } from './components/DocumentStudioView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ImageStudioView } from './components/ImageStudioView';
import { LibraryMemoryView } from './components/LibraryMemoryView';
import { PrintTranscript } from './components/PrintTranscript';
import { SettingsModal } from './components/SettingsModal';
import { Sidebar } from './components/Sidebar';
import { SplashScreen } from './components/SplashScreen';
import { VoiceCallOverlay } from './components/VoiceCallOverlay';
import {
  appendMessageToConversation,
  clearAllUserConversations,
  createConversationWithFirstMessage,
  createFirestoreId,
  createMemoryItem,
  createProject,
  createSavedItem,
  deleteAllUserDataAndAccount,
  deleteConversationAndMessages,
  deleteMemoryItem,
  deleteMessageFromConversation,
  deleteMessagesBatch,
  deleteProject,
  deleteSavedItem,
  sanitizeTitle,
  saveUserPreferences,
  subscribeConversations,
  subscribeMemories,
  subscribeMessages,
  subscribeProjects,
  subscribeSavedItems,
  subscribeUserPreferences,
  updateConversationArchive,
  updateConversationPin,
  updateConversationProject,
  updateConversationReasoningMode,
  updateConversationSummary,
  updateConversationTitle,
  updateMemoryItem,
  updateMessageFeedback,
  updateProject,
  updateUserMessageContent,
  upsertUserProfile,
} from './lib/chatStore';
import { exportConversationAsPdf, exportConversationAsTxt } from './lib/exportChat';
import { auth } from './lib/firebase';
import {
  applyAccentPaletteToDocument,
  clampIntensity,
  DEFAULT_ACCENT_GLOW,
  DEFAULT_CUSTOM_ACCENT_HEX,
  DEFAULT_SECONDARY_HEX,
  isValidHexColor,
  resolveAccentConfig,
} from './lib/themeAccent';
import {
  clampVoicePitch,
  clampVoiceReverb,
  clampVoiceVolume,
  DEFAULT_VOICE_EFFECT,
  DEFAULT_VOICE_PITCH,
  DEFAULT_VOICE_REVERB,
  DEFAULT_VOICE_SOUND_EFFECTS,
  getVoiceToneMeta,
  playBase64AudioWithEffects,
  playUiSoundCue,
  type PlaybackHandle,
  sanitizePlaybackRate,
  sanitizeVoiceEffect,
  sanitizeVoiceTone,
} from './lib/audioEffects';
import {
  DEFAULT_USER_PREFERENCES,
  type ChatAttachmentMeta,
  type ChatMessage,
  type Conversation,
  type MemoryItem,
  type MessageFeedback,
  type PendingAttachment,
  type Project,
  type ReasoningMode,
  type SavedItem,
  type SavedItemFormat,
  type SavedItemKind,
  type UserPreferences,
  type VoiceSettings,
  type VoiceTone,
  type WebSearchSource,
  type WorkspaceSection,
} from './types/chat';

function loadPreferencesForUser(uid: string): UserPreferences {
  try {
    const raw = localStorage.getItem(`raven_preferences_${uid}`);
    if (!raw) return DEFAULT_USER_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      ...DEFAULT_USER_PREFERENCES,
      ...parsed,
      customAccentHex: isValidHexColor(parsed.customAccentHex)
        ? parsed.customAccentHex.toUpperCase()
        : DEFAULT_CUSTOM_ACCENT_HEX,
      customSecondaryHex:
        parsed.customSecondaryHex === 'auto'
          ? 'auto'
          : isValidHexColor(parsed.customSecondaryHex)
          ? parsed.customSecondaryHex.toUpperCase()
          : DEFAULT_SECONDARY_HEX,
      accentIntensity: clampIntensity(parsed.accentIntensity),
      accentGlow:
        parsed.accentGlow === 'off' ||
        parsed.accentGlow === 'subtle' ||
        parsed.accentGlow === 'balanced' ||
        parsed.accentGlow === 'vivid'
          ? parsed.accentGlow
          : DEFAULT_ACCENT_GLOW,
      voiceTone: sanitizeVoiceTone(parsed.voiceTone),
      voiceEffect: sanitizeVoiceEffect(parsed.voiceEffect),
      voicePitch: clampVoicePitch(parsed.voicePitch),
      voiceReverb: clampVoiceReverb(parsed.voiceReverb),
      voiceSoundEffects:
        typeof parsed.voiceSoundEffects === 'boolean'
          ? parsed.voiceSoundEffects
          : DEFAULT_VOICE_SOUND_EFFECTS,
      playbackRate: sanitizePlaybackRate(parsed.playbackRate),
      voiceVolume: clampVoiceVolume(parsed.voiceVolume),
    };
  } catch {
    return DEFAULT_USER_PREFERENCES;
  }
}

function toVoiceSettings(prefs: UserPreferences): VoiceSettings {
  return {
    tone: sanitizeVoiceTone(prefs.voiceTone),
    autoRead: prefs.autoRead,
    playbackRate: sanitizePlaybackRate(prefs.playbackRate),
    voiceVolume: clampVoiceVolume(prefs.voiceVolume),
    zenMode: prefs.zenMode,
    voiceEffect: sanitizeVoiceEffect(prefs.voiceEffect ?? DEFAULT_VOICE_EFFECT),
    voicePitch: clampVoicePitch(prefs.voicePitch ?? DEFAULT_VOICE_PITCH),
    voiceReverb: clampVoiceReverb(prefs.voiceReverb ?? DEFAULT_VOICE_REVERB),
    voiceSoundEffects: prefs.voiceSoundEffects ?? DEFAULT_VOICE_SOUND_EFFECTS,
  };
}

function buildHistoryMessageContent(msg: ChatMessage): string {
  if (!msg.attachments || msg.attachments.length === 0) {
    return msg.content;
  }
  const names = msg.attachments.map((a) => a.name).join('، ');
  return `${msg.content}\n[مرفقات مرسلة مع هذه الرسالة: ${names}]`;
}

function RavenWorkspace() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [splashDone, setSplashDone] = useState(false);

  const [activeSection, setActiveSection] = useState<WorkspaceSection>('chat');
  const [activeProjectFilter, setActiveProjectFilter] = useState<string>('all');
  const [newChatProjectId, setNewChatProjectId] = useState<string | undefined>(undefined);
  const [draftSeed, setDraftSeed] = useState<ComposerDraftSeed | null>(null);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [libraryItems, setLibraryItems] = useState<SavedItem[]>([]);
  const [isLoadingConversations, setIsLoadingConversations] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [streamingMessage, setStreamingMessage] = useState<ChatMessage | null>(null);

  const [reasoningMode, setReasoningMode] = useState<ReasoningMode>('balanced');
  const [useWebSearch, setUseWebSearch] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [retryStatus, setRetryStatus] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isDesktopSidebarOpen, setIsDesktopSidebarOpen] = useState(true);

  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_USER_PREFERENCES);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isVoiceCallOpen, setIsVoiceCallOpen] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [loadingTtsMessageId, setLoadingTtsMessageId] = useState<string | null>(null);
  const [ttsError, setTtsError] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const sendingLockRef = useRef<boolean>(false);
  const ttsPlaybackRef = useRef<PlaybackHandle | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const preferencesRef = useRef<UserPreferences>(DEFAULT_USER_PREFERENCES);
  const prefsSaveTimerRef = useRef<number | null>(null);
  const pendingPrefsSaveRef = useRef<{ uid: string; prefs: UserPreferences } | null>(null);

  const sessionAttachmentsRef = useRef<Record<string, PendingAttachment[]>>({});
  const activeConvIdRef = useRef<string | null>(null);
  const nextOrderRef = useRef<number>(0);
  const messageCountRef = useRef<number>(0);

  // Sync theme, language, direction & live accent palette on html root
  useEffect(() => {
    const html = document.documentElement;
    html.lang = preferences.appLanguage;
    html.dir = preferences.appLanguage === 'en' ? 'ltr' : 'rtl';
    if (preferences.theme === 'light') {
      html.classList.remove('dark');
      html.classList.add('light');
    } else {
      html.classList.remove('light');
      html.classList.add('dark');
    }
    applyAccentPaletteToDocument(resolveAccentConfig(preferences));
  }, [
    preferences.appLanguage,
    preferences.theme,
    preferences.accentColor,
    preferences.customAccentHex,
    preferences.customSecondaryHex,
    preferences.accentIntensity,
    preferences.accentGlow,
  ]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    activeConvIdRef.current = activeConversationId;
  }, [activeConversationId]);

  useEffect(() => {
    nextOrderRef.current = messages.length > 0 ? messages[messages.length - 1].orderIndex + 1 : 0;
    messageCountRef.current = messages.length;
  }, [messages]);

  useEffect(() => {
    preferencesRef.current = preferences;
    if (ttsPlaybackRef.current) {
      ttsPlaybackRef.current.updateParams({
        effect: sanitizeVoiceEffect(preferences.voiceEffect ?? DEFAULT_VOICE_EFFECT),
        pitch: clampVoicePitch(preferences.voicePitch ?? DEFAULT_VOICE_PITCH),
        reverb: clampVoiceReverb(preferences.voiceReverb ?? DEFAULT_VOICE_REVERB),
        playbackRate: sanitizePlaybackRate(preferences.playbackRate),
        volume: clampVoiceVolume(preferences.voiceVolume),
      });
    }
  }, [preferences]);

  const handleStopSpeaking = useCallback(() => {
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;
    if (ttsPlaybackRef.current) {
      ttsPlaybackRef.current.stop();
      ttsPlaybackRef.current = null;
    }
    setSpeakingMessageId(null);
    setLoadingTtsMessageId(null);
  }, []);

  useEffect(() => {
    return () => {
      ttsAbortRef.current?.abort();
      if (ttsPlaybackRef.current) {
        ttsPlaybackRef.current.stop();
        ttsPlaybackRef.current = null;
      }
    };
  }, []);

  // Monitor Firebase Auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);

      if (firebaseUser) {
        const loaded = loadPreferencesForUser(firebaseUser.uid);
        setPreferences(loaded);
        setUseWebSearch(loaded.enableWebSearchByDefault);
        try {
          await upsertUserProfile(firebaseUser);
        } catch (err) {
          console.error('Failed to sync user profile:', err);
        }
      } else {
        handleStopSpeaking();
        setIsVoiceCallOpen(false);
        setPreferences(DEFAULT_USER_PREFERENCES);
        setIsSettingsOpen(false);
        setConversations([]);
        setProjects([]);
        setMemories([]);
        setLibraryItems([]);
        setMessages([]);
        setActiveConversationId(null);
        setStreamingMessage(null);
        setErrorText(null);
        sessionAttachmentsRef.current = {};
      }
    });
    return () => unsubscribe();
  }, [handleStopSpeaking]);

  // Subscribe to user preferences, projects, memories, library & conversations
  useEffect(() => {
    if (!user) return;
    setIsLoadingConversations(true);

    const unsubPrefs = subscribeUserPreferences(user.uid, (cloudPrefs) => {
      // Skip overwriting active local edits while a debounced save is pending
      if (pendingPrefsSaveRef.current?.uid === user.uid) return;
      setPreferences(cloudPrefs);
      try {
        localStorage.setItem(`raven_preferences_${user.uid}`, JSON.stringify(cloudPrefs));
      } catch {
        // ignore
      }
    });
    const unsubProjects = subscribeProjects(user.uid, setProjects);
    const unsubMemories = subscribeMemories(user.uid, setMemories);
    const unsubLibrary = subscribeSavedItems(user.uid, setLibraryItems);

    const unsubConversations = subscribeConversations(
      user.uid,
      (list) => {
        setConversations(list);
        setIsLoadingConversations(false);
      },
      (err) => {
        console.error('Conversations subscription error:', err);
        setIsLoadingConversations(false);
        setErrorText('تعذر تحميل سجل المحادثات من قاعدة البيانات.');
      }
    );

    return () => {
      unsubPrefs();
      unsubProjects();
      unsubMemories();
      unsubLibrary();
      unsubConversations();
    };
  }, [user]);

  // Subscribe to active conversation messages
  useEffect(() => {
    if (!user || !activeConversationId) {
      setMessages([]);
      setIsLoadingMessages(false);
      return;
    }

    setIsLoadingMessages(true);
    const unsubscribe = subscribeMessages(
      user.uid,
      activeConversationId,
      (list) => {
        setMessages(list);
        setIsLoadingMessages(false);
      },
      (err) => {
        console.error('Messages subscription error:', err);
        setIsLoadingMessages(false);
        setErrorText('تعذر تحميل رسائل المحادثة.');
      }
    );

    return () => unsubscribe();
  }, [user, activeConversationId]);

  const enrichedMessages = useMemo(() => {
    return messages.map((msg) => {
      const localList = sessionAttachmentsRef.current[msg.id];
      if (!localList || !msg.attachments || msg.attachments.length === 0) {
        return msg;
      }
      const previewById = new Map(
        localList.filter((item) => item.previewUrl).map((item) => [item.id, item.previewUrl])
      );
      if (previewById.size === 0) return msg;
      return {
        ...msg,
        attachments: msg.attachments.map((att) => ({
          ...att,
          previewUrl: att.previewUrl ?? previewById.get(att.id),
        })),
      };
    });
  }, [messages]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId]
  );

  useEffect(() => {
    if (activeConversation) {
      setReasoningMode(activeConversation.reasoningMode);
    }
  }, [activeConversation]);

  const getAuthToken = useCallback(async (): Promise<string | null> => {
    if (!user) return null;
    return user.getIdToken();
  }, [user]);

  const flushPendingPreferencesSave = useCallback(() => {
    if (prefsSaveTimerRef.current !== null) {
      window.clearTimeout(prefsSaveTimerRef.current);
      prefsSaveTimerRef.current = null;
    }
    const pending = pendingPrefsSaveRef.current;
    if (!pending) return;
    pendingPrefsSaveRef.current = null;
    void saveUserPreferences(pending.uid, pending.prefs).catch((err) => {
      console.error('Failed to persist preferences:', err);
    });
  }, []);

  useEffect(() => {
    return () => {
      flushPendingPreferencesSave();
    };
  }, [flushPendingPreferencesSave]);

  const handleUpdatePreferences = useCallback(
    (next: UserPreferences) => {
      setPreferences(next);
      if (next.zenMode) {
        setIsMobileSidebarOpen(false);
      }
      if (user) {
        try {
          localStorage.setItem(`raven_preferences_${user.uid}`, JSON.stringify(next));
        } catch {
          // ignore
        }
        pendingPrefsSaveRef.current = { uid: user.uid, prefs: next };
        if (prefsSaveTimerRef.current !== null) {
          window.clearTimeout(prefsSaveTimerRef.current);
        }
        prefsSaveTimerRef.current = window.setTimeout(() => {
          flushPendingPreferencesSave();
        }, 1000);
      }
    },
    [user, flushPendingPreferencesSave]
  );

  const handleUpdateVoiceSettings = useCallback(
    (nextVoice: VoiceSettings) => {
      const current = preferencesRef.current;
      handleUpdatePreferences({
        ...current,
        voiceTone: sanitizeVoiceTone(nextVoice.tone),
        autoRead: nextVoice.autoRead,
        playbackRate: sanitizePlaybackRate(nextVoice.playbackRate),
        voiceVolume: clampVoiceVolume(nextVoice.voiceVolume),
        zenMode: nextVoice.zenMode,
        voiceEffect: sanitizeVoiceEffect(nextVoice.voiceEffect ?? current.voiceEffect),
        voicePitch: clampVoicePitch(nextVoice.voicePitch ?? current.voicePitch),
        voiceReverb: clampVoiceReverb(nextVoice.voiceReverb ?? current.voiceReverb),
        voiceSoundEffects:
          typeof nextVoice.voiceSoundEffects === 'boolean'
            ? nextVoice.voiceSoundEffects
            : current.voiceSoundEffects ?? DEFAULT_VOICE_SOUND_EFFECTS,
      });
    },
    [handleUpdatePreferences]
  );

  const requestTtsAudio = useCallback(
    async (text: string, tone: VoiceTone, targetUser?: User | null, signal?: AbortSignal) => {
      const activeUser = targetUser ?? user;
      if (!activeUser) {
        throw new Error('يرجى تسجيل الدخول لاستخدام القراءة الصوتية.');
      }

      const idToken = await activeUser.getIdToken();
      const response = await fetch('/api/tts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ text, tone }),
        signal,
      });

      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || 'خدمة الصوت في RAVEN غير متاحة مؤقتاً.');
      }

      const data = (await response.json()) as { audioBase64?: string; mimeType?: string };
      if (!data.audioBase64 || !data.mimeType) {
        throw new Error('تعذر استلام المقطع الصوتي من RAVEN.');
      }
      return { audioBase64: data.audioBase64, mimeType: data.mimeType };
    },
    [user]
  );

  const handleSpeakMessage = useCallback(
    async (messageId: string, text: string, targetUser?: User | null) => {
      handleStopSpeaking();
      setTtsError(null);

      const controller = new AbortController();
      ttsAbortRef.current = controller;
      setLoadingTtsMessageId(messageId);

      try {
        const currentPrefs = preferencesRef.current;
        const { audioBase64, mimeType } = await requestTtsAudio(
          text,
          currentPrefs.voiceTone,
          targetUser,
          controller.signal
        );

        if (controller.signal.aborted) return;

        const handle = await playBase64AudioWithEffects({
          audioBase64,
          mimeType,
          settings: {
            effect: sanitizeVoiceEffect(currentPrefs.voiceEffect ?? DEFAULT_VOICE_EFFECT),
            pitch: clampVoicePitch(currentPrefs.voicePitch ?? DEFAULT_VOICE_PITCH),
            reverb: clampVoiceReverb(currentPrefs.voiceReverb ?? DEFAULT_VOICE_REVERB),
            playbackRate: sanitizePlaybackRate(currentPrefs.playbackRate),
            volume: clampVoiceVolume(currentPrefs.voiceVolume),
          },
          onEnded: () => {
            setSpeakingMessageId((prev) => (prev === messageId ? null : prev));
            if (ttsPlaybackRef.current === handle) ttsPlaybackRef.current = null;
          },
          onError: () => {
            setSpeakingMessageId((prev) => (prev === messageId ? null : prev));
            setTtsError('تعذر تشغيل المقطع الصوتي في المتصفح.');
            if (ttsPlaybackRef.current === handle) ttsPlaybackRef.current = null;
          },
        });

        ttsPlaybackRef.current = handle;
        setLoadingTtsMessageId(null);
        setSpeakingMessageId(messageId);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setLoadingTtsMessageId(null);
        setSpeakingMessageId(null);
        setTtsError(
          err instanceof Error ? err.message : 'خدمة القراءة الصوتية في RAVEN غير متاحة مؤقتاً.'
        );
      } finally {
        if (ttsAbortRef.current === controller) ttsAbortRef.current = null;
      }
    },
    [handleStopSpeaking, requestTtsAudio]
  );

  const handlePreviewTone = useCallback(
    async (tone: VoiceTone) => {
      handleStopSpeaking();
      const meta = getVoiceToneMeta(tone);
      const sample =
        preferencesRef.current.appLanguage === 'en' ? meta.previewSampleEn : meta.previewSampleAr;
      return requestTtsAudio(sample, tone);
    },
    [handleStopSpeaking, requestTtsAudio]
  );

  const handleNewChat = useCallback(() => {
    abortControllerRef.current?.abort();
    handleStopSpeaking();
    setIsGenerating(false);
    setStreamingMessage(null);
    setErrorText(null);
    setActiveConversationId(null);
    setNewChatProjectId(activeProjectFilter !== 'all' ? activeProjectFilter : undefined);
    activeConvIdRef.current = null;
    nextOrderRef.current = 0;
    messageCountRef.current = 0;
    setMessages([]);
  }, [handleStopSpeaking, activeProjectFilter]);

  const handleSelectConversation = useCallback(
    (id: string) => {
      if (id === activeConversationId) return;
      abortControllerRef.current?.abort();
      handleStopSpeaking();
      setIsGenerating(false);
      setStreamingMessage(null);
      setErrorText(null);
      setActiveConversationId(id);
      activeConvIdRef.current = id;
    },
    [activeConversationId, handleStopSpeaking]
  );

  const handleChangeReasoningMode = useCallback(
    async (mode: ReasoningMode) => {
      setReasoningMode(mode);
      if (user && activeConversationId) {
        try {
          await updateConversationReasoningMode(user.uid, activeConversationId, mode);
        } catch (err) {
          console.error('Failed to update reasoning mode:', err);
        }
      }
    },
    [user, activeConversationId]
  );

  const buildPersonalizationPayload = useCallback(
    (conversationId: string, explicitProjectId?: string) => {
      const prefs = preferencesRef.current;
      const conv = conversations.find((c) => c.id === conversationId);
      const projId = explicitProjectId ?? conv?.projectId;
      const proj = projId ? projects.find((p) => p.id === projId) : undefined;

      const scopedMemories = prefs.memoryEnabled
        ? memories
            .filter(
              (m) =>
                m.isActive &&
                (m.scope === 'global' ||
                  (m.scope === 'project' && projId && m.scopeId === projId) ||
                  (m.scope === 'conversation' && m.scopeId === conversationId))
            )
            .slice(0, 12)
            .map((m) => ({
              title: m.title,
              content: m.content,
              scope: m.scope,
              category: m.category,
            }))
        : [];

      return {
        persona: prefs.persona,
        responseTone: prefs.responseTone,
        responseLength: prefs.responseLength,
        preferredDialect: prefs.preferredDialect,
        appLanguage: prefs.appLanguage,
        projectInstructions: proj?.instructions,
        conversationSummary: conv?.summary,
        autoSummarizeUploads: prefs.autoSummarizeUploads,
        memories: scopedMemories,
      };
    },
    [conversations, projects, memories]
  );

  const streamAssistantReply = useCallback(
    async (params: {
      currentUser: User;
      conversationId: string;
      historyForApi: { role: 'user' | 'assistant'; content: string }[];
      attachments?: PendingAttachment[];
      assistantOrderIndex: number;
      nextMessageCount: number;
      mode: ReasoningMode;
      projectId?: string;
    }) => {
      const {
        currentUser,
        conversationId,
        historyForApi,
        attachments,
        assistantOrderIndex,
        nextMessageCount,
        mode,
        projectId,
      } = params;

      const controller = new AbortController();
      abortControllerRef.current = controller;
      const assistantMessageId = createFirestoreId();
      const requestId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : createFirestoreId();

      setIsGenerating(true);
      setErrorText(null);
      setStreamingMessage({
        id: assistantMessageId,
        userId: currentUser.uid,
        conversationId,
        role: 'assistant',
        content: '',
        orderIndex: assistantOrderIndex,
        createdAtMs: Date.now(),
        isStreaming: true,
      });

      let accumulated = '';
      let collectedSources: WebSearchSource[] = [];
      let wasAborted = false;
      const maxAttempts = 3;
      const baseDelayMs = 1200;

      const personalization = buildPersonalizationPayload(conversationId, projectId);

      try {
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          if (controller.signal.aborted) {
            wasAborted = true;
            break;
          }

          try {
            const idToken = await currentUser.getIdToken();
            const response = await fetch('/api/chat', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`,
              },
              body: JSON.stringify({
                requestId: `${requestId}_${attempt}`,
                messages: historyForApi,
                reasoningMode: mode,
                useWebSearch,
                personalization,
                attachments: attachments?.map(({ id, name, mimeType, sizeBytes, base64Data }) => ({
                  id,
                  name,
                  mimeType,
                  sizeBytes,
                  base64Data,
                })),
              }),
              signal: controller.signal,
            });

            if (!response.ok) {
              const errBody = (await response.json().catch(() => ({}))) as {
                error?: string;
                retryable?: boolean;
              };
              const status = response.status;
              const errorMsg = errBody.error || 'خدمة RAVEN غير متاحة مؤقتاً. يرجى المحاولة بعد قليل.';

              if (
                errBody.retryable !== false &&
                (status === 429 || status === 502 || status === 503 || status === 504) &&
                attempt < maxAttempts - 1
              ) {
                setRetryStatus(`جاري إعادة المحاولة (المحاولة ${attempt + 2} من ${maxAttempts})...`);
                const jitter = Math.floor(Math.random() * 400);
                const waitMs = baseDelayMs * Math.pow(2, attempt) + jitter;
                await new Promise((resolve) => setTimeout(resolve, waitMs));
                continue;
              }
              throw new Error(errorMsg);
            }

            if (!response.body) {
              throw new Error('تعذر استلام الرد من خدمة RAVEN. يرجى إعادة المحاولة.');
            }

            const reader = response.body.getReader();
            const decoder = new TextDecoder('utf-8');
            let buffer = '';

            while (true) {
              const { done, value } = await reader.read();
              if (done) break;

              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split('\n');
              buffer = lines.pop() ?? '';

              for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed.startsWith('data:')) continue;
                const jsonStr = trimmed.slice(5).trim();
                if (!jsonStr) continue;

                let payload: {
                  text?: string;
                  sources?: WebSearchSource[];
                  done?: boolean;
                  error?: string;
                  retryable?: boolean;
                };
                try {
                  payload = JSON.parse(jsonStr) as typeof payload;
                } catch {
                  continue;
                }

                if (payload.error) {
                  const streamErr = new Error(payload.error) as Error & { nonRetryable?: boolean };
                  if (payload.retryable === false) streamErr.nonRetryable = true;
                  throw streamErr;
                }
                if (Array.isArray(payload.sources) && payload.sources.length > 0) {
                  collectedSources = payload.sources;
                  setStreamingMessage((prev) =>
                    prev ? { ...prev, sources: collectedSources } : null
                  );
                }
                if (payload.text) {
                  accumulated += payload.text;
                  setStreamingMessage((prev) =>
                    prev ? { ...prev, content: accumulated } : null
                  );
                }
              }
            }

            break;
          } catch (err: unknown) {
            if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
              wasAborted = true;
              break;
            }

            const rawMsg = err instanceof Error ? err.message : '';
            const lowerMsg = rawMsg.toLowerCase();
            const isNetworkDrop =
              !navigator.onLine ||
              lowerMsg.includes('failed to fetch') ||
              lowerMsg.includes('networkerror') ||
              lowerMsg.includes('load failed') ||
              lowerMsg.includes('network request failed');

            const isRateLimitOrTransient =
              lowerMsg.includes('429') ||
              lowerMsg.includes('resource_exhausted') ||
              lowerMsg.includes('rate_limit') ||
              lowerMsg.includes('rate limit') ||
              lowerMsg.includes('unavailable') ||
              isNetworkDrop;

            const isExplicitNonRetryable =
              typeof err === 'object' &&
              err !== null &&
              'nonRetryable' in err &&
              (err as { nonRetryable?: boolean }).nonRetryable === true;

            if (!isExplicitNonRetryable && isRateLimitOrTransient && attempt < maxAttempts - 1) {
              setRetryStatus(`جاري إعادة المحاولة (المحاولة ${attempt + 2} من ${maxAttempts})...`);
              const jitter = Math.floor(Math.random() * 400);
              const waitMs = baseDelayMs * Math.pow(2, attempt) + jitter;
              await new Promise((resolve) => setTimeout(resolve, waitMs));
              continue;
            }

            throw err;
          }
        }
      } catch (err: unknown) {
        if (!wasAborted) {
          const rawMsg = err instanceof Error ? err.message : '';
          const lowerMsg = rawMsg.toLowerCase();
          const isNetworkDrop =
            !navigator.onLine ||
            lowerMsg.includes('failed to fetch') ||
            lowerMsg.includes('networkerror') ||
            lowerMsg.includes('load failed') ||
            lowerMsg.includes('network request failed');

          const msg = isNetworkDrop
            ? 'تعذر الاتصال بخدمة RAVEN بسبب انقطاع أو ضعف الاتصال بالإنترنت. يرجى المحاولة مرة أخرى.'
            : rawMsg || 'تعذر إكمال الرد من RAVEN مؤقتاً. يرجى المحاولة مرة أخرى.';
          setErrorText(msg);
        }
      } finally {
        setIsGenerating(false);
        setRetryStatus(null);
        sendingLockRef.current = false;
        abortControllerRef.current = null;
        setStreamingMessage(null);

        if (accumulated.trim()) {
          try {
            await appendMessageToConversation({
              uid: currentUser.uid,
              conversationId,
              messageId: assistantMessageId,
              role: 'assistant',
              content: accumulated,
              sources: collectedSources.length > 0 ? collectedSources : undefined,
              orderIndex: assistantOrderIndex,
              nextMessageCount,
            });
          } catch (persistErr) {
            console.error('Failed to save assistant reply to Firestore:', persistErr);
            setErrorText('تم توليد الرد ولكن تعذر حفظه في قاعدة البيانات.');
          }

          if (!wasAborted) {
            if (preferencesRef.current.autoRead) {
              void handleSpeakMessage(assistantMessageId, accumulated, currentUser);
            } else {
              playUiSoundCue('receive', {
                enabled: preferencesRef.current.voiceSoundEffects ?? DEFAULT_VOICE_SOUND_EFFECTS,
                volume: preferencesRef.current.voiceVolume,
              });
            }
          }
        }
      }
    },
    [handleSpeakMessage, useWebSearch, buildPersonalizationPayload]
  );

  const generateAutoTitle = useCallback(
    async (currentUser: User, conversationId: string, firstMessage: string) => {
      try {
        const idToken = await currentUser.getIdToken();
        const res = await fetch('/api/title', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ firstMessage }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { title?: string };
        if (data.title) {
          await updateConversationTitle(currentUser.uid, conversationId, data.title);
        }
      } catch {
        // Non-critical background title update
      }
    },
    []
  );

  const handleSendMessage = useCallback(
    async (rawContent: string, attachments?: PendingAttachment[]) => {
      if (!user || isGenerating || sendingLockRef.current) return;
      if (!navigator.onLine) {
        setErrorText('لا يوجد اتصال بالإنترنت حالياً. يرجى التحقق من الشبكة والمحاولة مجدداً.');
        return;
      }
      const content = rawContent.trim();
      const pendingList = attachments ?? [];
      if (!content && pendingList.length === 0) return;

      sendingLockRef.current = true;
      playUiSoundCue('send', {
        enabled: preferencesRef.current.voiceSoundEffects ?? DEFAULT_VOICE_SOUND_EFFECTS,
        volume: preferencesRef.current.voiceVolume,
      });
      const finalText =
        content || 'يرجى قراءة وتحليل المرفقات المرسلة والإجابة عنها بالتفصيل.';

      setErrorText(null);
      let convId = activeConversationId;
      const userMessageId = createFirestoreId();

      const attachmentMetas: ChatAttachmentMeta[] | undefined =
        pendingList.length > 0
          ? pendingList.map(({ id, name, mimeType, sizeBytes, kind, previewUrl }) => ({
              id,
              name,
              mimeType,
              sizeBytes,
              kind,
              previewUrl,
            }))
          : undefined;

      if (pendingList.length > 0) {
        sessionAttachmentsRef.current[userMessageId] = pendingList;
      }

      if (!convId) {
        convId = createFirestoreId();
        const titleSeed =
          content ||
          (pendingList.length > 0 ? `تحليل: ${pendingList[0].name}` : 'محادثة جديدة');
        const initialTitle = sanitizeTitle(
          titleSeed.length > 48 ? `${titleSeed.slice(0, 48)}...` : titleSeed
        );
        const assignedProject =
          newChatProjectId ?? (activeProjectFilter !== 'all' ? activeProjectFilter : undefined);

        setActiveConversationId(convId);
        activeConvIdRef.current = convId;

        try {
          await createConversationWithFirstMessage({
            uid: user.uid,
            conversationId: convId,
            title: initialTitle,
            reasoningMode,
            projectId: assignedProject,
            messageId: userMessageId,
            userContent: finalText,
            attachments: attachmentMetas,
          });
        } catch (err) {
          sendingLockRef.current = false;
          console.error('Failed to create conversation:', err);
          setErrorText('تعذر إنشاء المحادثة وحفظها في قاعدة البيانات.');
          return;
        }

        void generateAutoTitle(user, convId, titleSeed);

        await streamAssistantReply({
          currentUser: user,
          conversationId: convId,
          historyForApi: [{ role: 'user', content: finalText }],
          attachments: pendingList,
          assistantOrderIndex: 1,
          nextMessageCount: 2,
          mode: reasoningMode,
          projectId: assignedProject,
        });
      } else {
        const nextOrder =
          messages.length > 0 ? messages[messages.length - 1].orderIndex + 1 : 0;
        const countAfterUser = messages.length + 1;

        try {
          await appendMessageToConversation({
            uid: user.uid,
            conversationId: convId,
            messageId: userMessageId,
            role: 'user',
            content: finalText,
            attachments: attachmentMetas,
            orderIndex: nextOrder,
            nextMessageCount: countAfterUser,
          });
        } catch (err) {
          sendingLockRef.current = false;
          console.error('Failed to append user message:', err);
          setErrorText('تعذر إرسال وحفظ الرسالة في قاعدة البيانات.');
          return;
        }

        const historyForApi = [
          ...messages.map((m) => ({
            role: m.role,
            content: buildHistoryMessageContent(m),
          })),
          { role: 'user' as const, content: finalText },
        ];

        await streamAssistantReply({
          currentUser: user,
          conversationId: convId,
          historyForApi,
          attachments: pendingList,
          assistantOrderIndex: nextOrder + 1,
          nextMessageCount: countAfterUser + 1,
          mode: reasoningMode,
        });
      }
    },
    [
      user,
      isGenerating,
      activeConversationId,
      reasoningMode,
      messages,
      newChatProjectId,
      activeProjectFilter,
      generateAutoTitle,
      streamAssistantReply,
    ]
  );

  const handleEditUserMessage = useCallback(
    async (messageId: string, newContent: string) => {
      if (!user || !activeConversationId || isGenerating || sendingLockRef.current) return;
      const targetIndex = messages.findIndex((m) => m.id === messageId && m.role === 'user');
      if (targetIndex === -1) return;

      sendingLockRef.current = true;
      setErrorText(null);
      const targetMsg = messages[targetIndex];
      const subsequentIds = messages.slice(targetIndex + 1).map((m) => m.id);
      const truncatedCount = targetIndex + 1;

      try {
        await updateUserMessageContent(user.uid, activeConversationId, messageId, newContent);
        if (subsequentIds.length > 0) {
          await deleteMessagesBatch(user.uid, activeConversationId, subsequentIds, truncatedCount);
        }
      } catch (err) {
        sendingLockRef.current = false;
        console.error('Failed to edit message:', err);
        setErrorText('تعذر حفظ تعديل الرسالة.');
        return;
      }

      const historyBase = [
        ...messages.slice(0, targetIndex).map((m) => ({
          role: m.role,
          content: buildHistoryMessageContent(m),
        })),
        { role: 'user' as const, content: newContent },
      ];

      await streamAssistantReply({
        currentUser: user,
        conversationId: activeConversationId,
        historyForApi: historyBase,
        attachments: sessionAttachmentsRef.current[messageId],
        assistantOrderIndex: targetMsg.orderIndex + 1,
        nextMessageCount: truncatedCount + 1,
        mode: reasoningMode,
      });
    },
    [user, activeConversationId, isGenerating, messages, reasoningMode, streamAssistantReply]
  );

  const handlePersistVoiceTurn = useCallback(
    async (userText: string, assistantText: string) => {
      if (!user) return;
      const cleanUser = userText.trim();
      const cleanAssistant = assistantText.trim();
      if (!cleanUser && !cleanAssistant) return;

      let convId = activeConvIdRef.current;

      try {
        if (!convId) {
          convId = createFirestoreId();
          activeConvIdRef.current = convId;
          setActiveConversationId(convId);

          const firstText = cleanUser || 'محادثة صوتية مع RAVEN';
          const initialTitle = sanitizeTitle(
            firstText.length > 48 ? `${firstText.slice(0, 48)}...` : firstText
          );

          await createConversationWithFirstMessage({
            uid: user.uid,
            conversationId: convId,
            title: initialTitle,
            reasoningMode,
            messageId: createFirestoreId(),
            userContent: firstText,
          });

          nextOrderRef.current = 1;
          messageCountRef.current = 1;

          if (cleanAssistant) {
            await appendMessageToConversation({
              uid: user.uid,
              conversationId: convId,
              messageId: createFirestoreId(),
              role: 'assistant',
              content: cleanAssistant,
              orderIndex: 1,
              nextMessageCount: 2,
            });
            nextOrderRef.current = 2;
            messageCountRef.current = 2;
          }

          if (cleanUser) void generateAutoTitle(user, convId, cleanUser);
          return;
        }

        if (cleanUser) {
          const userOrder = nextOrderRef.current;
          const nextCount = messageCountRef.current + 1;
          nextOrderRef.current = userOrder + 1;
          messageCountRef.current = nextCount;

          await appendMessageToConversation({
            uid: user.uid,
            conversationId: convId,
            messageId: createFirestoreId(),
            role: 'user',
            content: cleanUser,
            orderIndex: userOrder,
            nextMessageCount: nextCount,
          });
        }

        if (cleanAssistant) {
          const assistantOrder = nextOrderRef.current;
          const nextCount = messageCountRef.current + 1;
          nextOrderRef.current = assistantOrder + 1;
          messageCountRef.current = nextCount;

          await appendMessageToConversation({
            uid: user.uid,
            conversationId: convId,
            messageId: createFirestoreId(),
            role: 'assistant',
            content: cleanAssistant,
            orderIndex: assistantOrder,
            nextMessageCount: nextCount,
          });
        }
      } catch (err) {
        console.error('Failed to save voice turn:', err);
      }
    },
    [user, reasoningMode, generateAutoTitle]
  );

  const handleStopGenerating = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const handleRegenerateLast = useCallback(async () => {
    if (!user || !activeConversationId || isGenerating || sendingLockRef.current || messages.length === 0) {
      return;
    }
    if (!navigator.onLine) {
      setErrorText('لا يوجد اتصال بالإنترنت حالياً. يرجى التحقق من الشبكة والمحاولة مجدداً.');
      return;
    }
    sendingLockRef.current = true;

    const lastMsg = messages[messages.length - 1];
    let baseMessages = messages;

    if (lastMsg.role === 'assistant') {
      try {
        await deleteMessageFromConversation(
          user.uid,
          activeConversationId,
          lastMsg.id,
          Math.max(0, messages.length - 1)
        );
        baseMessages = messages.slice(0, -1);
      } catch (err) {
        sendingLockRef.current = false;
        console.error('Failed to remove previous reply:', err);
        setErrorText('تعذر إعادة توليد الرد.');
        return;
      }
    }

    if (baseMessages.length === 0) {
      sendingLockRef.current = false;
      return;
    }
    const latestUserMsg = baseMessages[baseMessages.length - 1];
    const nextOrder = latestUserMsg.orderIndex + 1;
    const preservedAttachments =
      latestUserMsg.role === 'user' ? sessionAttachmentsRef.current[latestUserMsg.id] : undefined;

    await streamAssistantReply({
      currentUser: user,
      conversationId: activeConversationId,
      historyForApi: baseMessages.map((m, idx) => ({
        role: m.role,
        content:
          idx === baseMessages.length - 1 && preservedAttachments
            ? m.content
            : buildHistoryMessageContent(m),
      })),
      attachments: preservedAttachments,
      assistantOrderIndex: nextOrder,
      nextMessageCount: baseMessages.length + 1,
      mode: reasoningMode,
    });
  }, [user, activeConversationId, isGenerating, messages, reasoningMode, streamAssistantReply]);

  const handleRetryError = useCallback(async () => {
    if (!user || !activeConversationId || isGenerating || messages.length === 0) return;
    await handleRegenerateLast();
  }, [user, activeConversationId, isGenerating, messages.length, handleRegenerateLast]);

  const handleRateMessage = useCallback(
    async (messageId: string, feedback: MessageFeedback) => {
      if (!user || !activeConversationId) return;
      try {
        await updateMessageFeedback(user.uid, activeConversationId, messageId, feedback);
      } catch (err) {
        console.error('Failed to persist message feedback:', err);
        setErrorText('تعذر حفظ تقييمك في قاعدة البيانات مؤقتاً.');
      }
    },
    [user, activeConversationId]
  );

  const handleSaveToLibrary = useCallback(
    async (item: {
      kind: SavedItemKind;
      format: SavedItemFormat;
      title: string;
      content: string;
      sourceConversationId?: string;
    }) => {
      if (!user) return;
      await createSavedItem({
        uid: user.uid,
        ...item,
      });
    },
    [user]
  );

  const handleDeleteConversation = useCallback(
    async (id: string) => {
      if (!user) return;
      if (id === activeConversationId) {
        abortControllerRef.current?.abort();
        handleStopSpeaking();
        setIsGenerating(false);
        setStreamingMessage(null);
        setActiveConversationId(null);
        activeConvIdRef.current = null;
        nextOrderRef.current = 0;
        messageCountRef.current = 0;
        setMessages([]);
      }
      await deleteConversationAndMessages(user.uid, id);
    },
    [user, activeConversationId, handleStopSpeaking]
  );

  const handleClearAllConversations = useCallback(async () => {
    if (!user || conversations.length === 0) return;
    abortControllerRef.current?.abort();
    handleStopSpeaking();
    setIsGenerating(false);
    setStreamingMessage(null);
    setActiveConversationId(null);
    activeConvIdRef.current = null;
    nextOrderRef.current = 0;
    messageCountRef.current = 0;
    setMessages([]);
    await clearAllUserConversations(
      user.uid,
      conversations.map((c) => c.id)
    );
  }, [user, conversations, handleStopSpeaking]);

  const handleSignOut = useCallback(async () => {
    abortControllerRef.current?.abort();
    handleStopSpeaking();
    setIsVoiceCallOpen(false);
    await signOut(auth);
  }, [handleStopSpeaking]);

  const userLabel = user?.displayName || user?.email?.split('@')[0] || 'صديقي';

  const handleExportTxt = useCallback(() => {
    exportConversationAsTxt(activeConversation, messages, userLabel);
  }, [activeConversation, messages, userLabel]);

  const handleExportPdf = useCallback(() => {
    exportConversationAsPdf(activeConversation?.title || 'محادثة RAVEN');
  }, [activeConversation]);

  if (!splashDone) {
    return <SplashScreen isReady={authReady} onFinish={() => setSplashDone(true)} />;
  }

  if (!authReady) {
    return <SplashScreen isReady={false} onFinish={() => {}} />;
  }

  if (!user) {
    return <AuthScreen />;
  }

  return (
    <>
      <div
        dir={preferences.appLanguage === 'en' ? 'ltr' : 'rtl'}
        className="raven-theme-shell h-dvh w-full overflow-hidden flex bg-[#050811] text-slate-100 print:hidden"
      >
        {!preferences.zenMode && (
          <Sidebar
            user={user}
            conversations={conversations}
            projects={projects}
            activeConversationId={activeConversationId}
            activeSection={activeSection}
            activeProjectFilter={activeProjectFilter}
            isLoadingConversations={isLoadingConversations}
            isMobileOpen={isMobileSidebarOpen}
            isDesktopOpen={isDesktopSidebarOpen}
            voiceTone={preferences.voiceTone}
            appLanguage={preferences.appLanguage}
            onCloseMobile={() => setIsMobileSidebarOpen(false)}
            onChangeSection={setActiveSection}
            onChangeProjectFilter={setActiveProjectFilter}
            onNewChat={handleNewChat}
            onSelectConversation={handleSelectConversation}
            onRenameConversation={(id, title) => updateConversationTitle(user.uid, id, title)}
            onTogglePinConversation={(id, next) => updateConversationPin(user.uid, id, next)}
            onToggleArchiveConversation={(id, next) => updateConversationArchive(user.uid, id, next)}
            onAssignConversationProject={(id, pid) => updateConversationProject(user.uid, id, pid)}
            onDeleteConversation={handleDeleteConversation}
            onClearAllConversations={handleClearAllConversations}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onSignOut={handleSignOut}
          />
        )}

        {activeSection === 'chat' && (
          <ChatViewport
            activeConversation={activeConversation}
            messages={enrichedMessages}
            streamingMessage={streamingMessage}
            isLoadingMessages={isLoadingMessages}
            isGenerating={isGenerating}
            isOnline={isOnline}
            retryStatus={retryStatus}
            reasoningMode={reasoningMode}
            useWebSearch={useWebSearch}
            preferences={preferences}
            userDisplayName={userLabel}
            speakingMessageId={speakingMessageId}
            loadingTtsMessageId={loadingTtsMessageId}
            ttsError={ttsError}
            errorText={errorText}
            isDesktopSidebarOpen={isDesktopSidebarOpen}
            draftSeed={draftSeed}
            onConsumeDraftSeed={() => setDraftSeed(null)}
            onToggleDesktopSidebar={() => setIsDesktopSidebarOpen((v) => !v)}
            onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
            onNewChat={handleNewChat}
            onChangeReasoningMode={handleChangeReasoningMode}
            onToggleWebSearch={() => setUseWebSearch((v) => !v)}
            onSendMessage={handleSendMessage}
            onEditUserMessage={handleEditUserMessage}
            onStopGenerating={handleStopGenerating}
            onRegenerateLast={handleRegenerateLast}
            onRetryError={handleRetryError}
            onExportTxt={handleExportTxt}
            onExportPdf={handleExportPdf}
            onSpeakMessage={(id, text) => void handleSpeakMessage(id, text)}
            onStopSpeaking={handleStopSpeaking}
            onClearTtsError={() => setTtsError(null)}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onExitZenMode={() =>
              handleUpdatePreferences({ ...preferences, zenMode: false })
            }
            onOpenVoiceCall={() => {
              handleStopSpeaking();
              setIsVoiceCallOpen(true);
            }}
            onRateMessage={(messageId, feedback) => void handleRateMessage(messageId, feedback)}
            onSaveReplyToLibrary={(msg) =>
              handleSaveToLibrary({
                kind: 'note',
                format: 'md',
                title: activeConversation?.title || 'ملاحظة من المحادثة',
                content: msg.content,
                sourceConversationId: activeConversation?.id,
              })
            }
            onSaveReplyToMemory={async (msg) => {
              await createMemoryItem({
                uid: user.uid,
                scope: activeConversation ? 'conversation' : 'global',
                scopeId: activeConversation?.id || 'global',
                category: 'fact',
                title: activeConversation?.title?.slice(0, 60) || 'معلومة من المحادثة',
                content: msg.content.slice(0, 1200),
              });
            }}
            getAuthToken={getAuthToken}
          />
        )}

        {activeSection === 'images' && (
          <ImageStudioView
            appLanguage={preferences.appLanguage}
            isDesktopSidebarOpen={isDesktopSidebarOpen}
            onToggleDesktopSidebar={() => setIsDesktopSidebarOpen((v) => !v)}
            onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
            getAuthToken={getAuthToken}
            onSendImageToChat={(attachment, prompt) => {
              setDraftSeed({ id: attachment.id, attachment, prompt });
              setActiveSection('chat');
            }}
            onSaveToLibrary={handleSaveToLibrary}
          />
        )}

        {activeSection === 'documents' && (
          <DocumentStudioView
            appLanguage={preferences.appLanguage}
            isDesktopSidebarOpen={isDesktopSidebarOpen}
            onToggleDesktopSidebar={() => setIsDesktopSidebarOpen((v) => !v)}
            onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
            getAuthToken={getAuthToken}
            onSaveToLibrary={handleSaveToLibrary}
          />
        )}

        {activeSection === 'codelab' && (
          <CodeLabView
            appLanguage={preferences.appLanguage}
            isDesktopSidebarOpen={isDesktopSidebarOpen}
            onToggleDesktopSidebar={() => setIsDesktopSidebarOpen((v) => !v)}
            onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
            getAuthToken={getAuthToken}
            onSaveToLibrary={handleSaveToLibrary}
          />
        )}

        {activeSection === 'datalab' && (
          <DataLabView
            appLanguage={preferences.appLanguage}
            isDesktopSidebarOpen={isDesktopSidebarOpen}
            onToggleDesktopSidebar={() => setIsDesktopSidebarOpen((v) => !v)}
            onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
            getAuthToken={getAuthToken}
            onSaveToLibrary={handleSaveToLibrary}
          />
        )}

        {activeSection === 'library' && (
          <LibraryMemoryView
            appLanguage={preferences.appLanguage}
            isDesktopSidebarOpen={isDesktopSidebarOpen}
            onToggleDesktopSidebar={() => setIsDesktopSidebarOpen((v) => !v)}
            onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
            getAuthToken={getAuthToken}
            memories={memories}
            projects={projects}
            libraryItems={libraryItems}
            conversations={conversations}
            activeConversation={activeConversation}
            activeMessages={messages}
            memoryEnabled={preferences.memoryEnabled}
            onToggleMemoryEnabled={(enabled) =>
              handleUpdatePreferences({ ...preferences, memoryEnabled: enabled })
            }
            onCreateMemory={async (params) => {
              await createMemoryItem({ uid: user.uid, ...params });
            }}
            onUpdateMemory={(id, updates) => updateMemoryItem(user.uid, id, updates)}
            onDeleteMemory={(id) => deleteMemoryItem(user.uid, id)}
            onUpdateConversationSummary={(cid, sum) => updateConversationSummary(user.uid, cid, sum)}
            onCreateProject={async (params) => {
              await createProject({ uid: user.uid, ...params });
            }}
            onUpdateProject={(id, updates) => updateProject(user.uid, id, updates)}
            onDeleteProject={(id) => deleteProject(user.uid, id)}
            onStartChatInProject={(projectId) => {
              setActiveProjectFilter(projectId);
              setNewChatProjectId(projectId);
              setActiveConversationId(null);
              activeConvIdRef.current = null;
              setMessages([]);
              setActiveSection('chat');
            }}
            onDeleteSavedItem={(id) => deleteSavedItem(user.uid, id)}
          />
        )}
      </div>

      <SettingsModal
        isOpen={isSettingsOpen}
        preferences={preferences}
        userEmail={user.email || ''}
        userDisplayName={userLabel}
        conversationCount={conversations.length}
        onUpdatePreferences={handleUpdatePreferences}
        onPreviewTone={handlePreviewTone}
        onOpenMemoryManager={() => setActiveSection('library')}
        onClearAllConversations={handleClearAllConversations}
        onDeleteAccountAndData={() =>
          deleteAllUserDataAndAccount(
            user,
            conversations.map((c) => c.id)
          )
        }
        onClose={() => {
          flushPendingPreferencesSave();
          setIsSettingsOpen(false);
        }}
      />

      <VoiceCallOverlay
        isOpen={isVoiceCallOpen}
        user={user}
        voiceSettings={toVoiceSettings(preferences)}
        onUpdateVoiceSettings={handleUpdateVoiceSettings}
        onPersistVoiceTurn={(u, a) => void handlePersistVoiceTurn(u, a)}
        onClose={() => setIsVoiceCallOpen(false)}
      />

      {activeSection === 'chat' && (
        <PrintTranscript
          conversation={activeConversation}
          messages={messages}
          userLabel={userLabel}
        />
      )}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <RavenWorkspace />
    </ErrorBoundary>
  );
}
