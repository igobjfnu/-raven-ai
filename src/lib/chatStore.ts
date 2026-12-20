import { deleteUser, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  DEFAULT_USER_PREFERENCES,
  type AccentColor,
  type AccentGlow,
  type ChatAttachmentMeta,
  type ChatMessage,
  type Conversation,
  type MemoryCategory,
  type MemoryItem,
  type MemoryScope,
  type MessageFeedback,
  type MessageRole,
  type Project,
  type ProjectColor,
  type ReasoningMode,
  type SavedItem,
  type SavedItemFormat,
  type SavedItemKind,
  type UserPreferences,
  type WebSearchSource,
} from '../types/chat';
import {
  clampIntensity,
  DEFAULT_ACCENT_GLOW,
  DEFAULT_CUSTOM_ACCENT_HEX,
  DEFAULT_SECONDARY_HEX,
  isValidHexColor,
} from './themeAccent';
import {
  clampVoicePitch,
  clampVoiceReverb,
  clampVoiceVolume,
  DEFAULT_VOICE_SOUND_EFFECTS,
  sanitizePlaybackRate,
  sanitizeVoiceEffect,
  sanitizeVoiceTone,
} from './audioEffects';

const VALID_ACCENT_COLORS = new Set<AccentColor>([
  'violet',
  'blue',
  'indigo',
  'cyan',
  'emerald',
  'rose',
  'amber',
  'custom',
]);
const VALID_ACCENT_GLOWS = new Set<AccentGlow>(['off', 'subtle', 'balanced', 'vivid']);

const MAX_TITLE_LENGTH = 140;
const MAX_CONTENT_LENGTH = 64000;
const MAX_ATTACHMENTS_JSON_LENGTH = 4000;
const MAX_SOURCES_JSON_LENGTH = 6000;
const MAX_DISPLAY_NAME_LENGTH = 120;
const MAX_EMAIL_LENGTH = 254;
const MAX_PHOTO_URL_LENGTH = 1000;

export function createFirestoreId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '');
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (
    typeof val === 'object' &&
    val !== null &&
    'toMillis' in val &&
    typeof (val as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

export function sanitizeTitle(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned) return 'محادثة جديدة';
  return cleaned.slice(0, MAX_TITLE_LENGTH);
}

export function sanitizeContent(raw: string): string {
  const cleaned = raw.trim();
  if (!cleaned) return '';
  return cleaned.slice(0, MAX_CONTENT_LENGTH);
}

function serializeAttachmentsMeta(attachments?: ChatAttachmentMeta[]): string | undefined {
  if (!attachments || attachments.length === 0) return undefined;
  const compact = attachments.slice(0, 6).map((item) => ({
    id: item.id.slice(0, 64),
    name: item.name.slice(0, 140),
    mimeType: item.mimeType.slice(0, 120),
    sizeBytes: Math.max(0, Math.round(item.sizeBytes)),
    kind: item.kind,
  }));
  const json = JSON.stringify(compact);
  if (json.length > MAX_ATTACHMENTS_JSON_LENGTH) {
    return undefined;
  }
  return json;
}

function parseAttachmentsMeta(raw: unknown): ChatAttachmentMeta[] | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return undefined;
    const valid: ChatAttachmentMeta[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Partial<ChatAttachmentMeta>;
      if (typeof obj.name !== 'string' || typeof obj.id !== 'string') continue;
      valid.push({
        id: obj.id,
        name: obj.name,
        mimeType: typeof obj.mimeType === 'string' ? obj.mimeType : 'application/octet-stream',
        sizeBytes: typeof obj.sizeBytes === 'number' ? obj.sizeBytes : 0,
        kind:
          obj.kind === 'image' ||
          obj.kind === 'pdf' ||
          obj.kind === 'word' ||
          obj.kind === 'excel' ||
          obj.kind === 'text' ||
          obj.kind === 'other'
            ? obj.kind
            : 'other',
      });
    }
    return valid.length > 0 ? valid : undefined;
  } catch {
    return undefined;
  }
}

function serializeSources(sources?: WebSearchSource[]): string | undefined {
  if (!sources || sources.length === 0) return undefined;
  const compact = sources
    .filter((s) => typeof s.url === 'string' && s.url.startsWith('http'))
    .slice(0, 10)
    .map((s) => ({
      title: (s.title || s.url).slice(0, 180),
      url: s.url.slice(0, 420),
    }));
  if (compact.length === 0) return undefined;
  const json = JSON.stringify(compact);
  if (json.length > MAX_SOURCES_JSON_LENGTH) return undefined;
  return json;
}

function parseSources(raw: unknown): WebSearchSource[] | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return undefined;
    const list: WebSearchSource[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Partial<WebSearchSource>;
      if (typeof obj.url === 'string' && obj.url.startsWith('http')) {
        list.push({
          title: typeof obj.title === 'string' && obj.title.trim() ? obj.title : obj.url,
          url: obj.url,
        });
      }
    }
    return list.length > 0 ? list : undefined;
  } catch {
    return undefined;
  }
}

export async function upsertUserProfile(user: User): Promise<void> {
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const email = (user.email ?? 'user@nova-ai.local').slice(0, MAX_EMAIL_LENGTH);
  const displayName = (user.displayName?.trim() || email.split('@')[0] || 'مستخدم RAVEN').slice(
    0,
    MAX_DISPLAY_NAME_LENGTH
  );
  const photoURL = user.photoURL ? user.photoURL.slice(0, MAX_PHOTO_URL_LENGTH) : undefined;

  try {
    const existingSnap = await getDoc(userRef);
    if (!existingSnap.exists()) {
      const payload: Record<string, unknown> = {
        uid: user.uid,
        email,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (photoURL) payload.photoURL = photoURL;
      await setDoc(userRef, payload);
    } else {
      const updatePayload: Record<string, unknown> = {
        email,
        displayName,
        updatedAt: serverTimestamp(),
      };
      if (photoURL) updatePayload.photoURL = photoURL;
      await updateDoc(userRef, updatePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export function subscribeUserPreferences(
  uid: string,
  onData: (prefs: UserPreferences) => void
): Unsubscribe {
  const prefRef = doc(db, 'users', uid, 'settings', 'preferences');
  return onSnapshot(
    prefRef,
    (snap) => {
      if (!snap.exists()) return;
      const d = snap.data();
      onData({
        appLanguage: d.appLanguage === 'en' ? 'en' : 'ar',
        theme: d.theme === 'light' ? 'light' : 'dark',
        accentColor:
          typeof d.accentColor === 'string' && VALID_ACCENT_COLORS.has(d.accentColor as AccentColor)
            ? (d.accentColor as AccentColor)
            : 'violet',
        customAccentHex: isValidHexColor(d.customAccentHex)
          ? d.customAccentHex.toUpperCase()
          : DEFAULT_CUSTOM_ACCENT_HEX,
        customSecondaryHex:
          d.customSecondaryHex === 'auto'
            ? 'auto'
            : isValidHexColor(d.customSecondaryHex)
            ? d.customSecondaryHex.toUpperCase()
            : DEFAULT_SECONDARY_HEX,
        accentIntensity: clampIntensity(
          typeof d.accentIntensity === 'number' ? d.accentIntensity : undefined
        ),
        accentGlow:
          typeof d.accentGlow === 'string' && VALID_ACCENT_GLOWS.has(d.accentGlow as AccentGlow)
            ? (d.accentGlow as AccentGlow)
            : DEFAULT_ACCENT_GLOW,
        persona:
          d.persona === 'academic' ||
          d.persona === 'developer' ||
          d.persona === 'creative' ||
          d.persona === 'executive' ||
          d.persona === 'general'
            ? d.persona
            : 'general',
        responseTone:
          d.responseTone === 'formal' ||
          d.responseTone === 'friendly' ||
          d.responseTone === 'concise' ||
          d.responseTone === 'balanced'
            ? d.responseTone
            : 'balanced',
        responseLength:
          d.responseLength === 'short' ||
          d.responseLength === 'detailed' ||
          d.responseLength === 'medium'
            ? d.responseLength
            : 'medium',
        preferredDialect:
          d.preferredDialect === 'fusha' ||
          d.preferredDialect === 'iraqi' ||
          d.preferredDialect === 'english' ||
          d.preferredDialect === 'auto'
            ? d.preferredDialect
            : 'auto',
        voiceTone: sanitizeVoiceTone(d.voiceTone),
        voiceEffect: sanitizeVoiceEffect(d.voiceEffect),
        voicePitch: clampVoicePitch(d.voicePitch),
        voiceReverb: clampVoiceReverb(d.voiceReverb),
        voiceSoundEffects:
          typeof d.voiceSoundEffects === 'boolean'
            ? d.voiceSoundEffects
            : DEFAULT_VOICE_SOUND_EFFECTS,
        autoRead: typeof d.autoRead === 'boolean' ? d.autoRead : DEFAULT_USER_PREFERENCES.autoRead,
        playbackRate: sanitizePlaybackRate(d.playbackRate),
        voiceVolume: clampVoiceVolume(d.voiceVolume),
        zenMode: typeof d.zenMode === 'boolean' ? d.zenMode : false,
        sendOnEnter: typeof d.sendOnEnter === 'boolean' ? d.sendOnEnter : true,
        showThinkingIndicator:
          typeof d.showThinkingIndicator === 'boolean' ? d.showThinkingIndicator : true,
        enableWebSearchByDefault:
          typeof d.enableWebSearchByDefault === 'boolean' ? d.enableWebSearchByDefault : false,
        autoCompressImages:
          typeof d.autoCompressImages === 'boolean' ? d.autoCompressImages : true,
        autoSummarizeUploads:
          typeof d.autoSummarizeUploads === 'boolean' ? d.autoSummarizeUploads : true,
        memoryEnabled: typeof d.memoryEnabled === 'boolean' ? d.memoryEnabled : true,
        notificationsEnabled:
          typeof d.notificationsEnabled === 'boolean' ? d.notificationsEnabled : true,
      });
    },
    (error) => {
      console.error('Preferences subscription warning:', error);
    }
  );
}

export async function saveUserPreferences(uid: string, prefs: UserPreferences): Promise<void> {
  const path = `users/${uid}/settings/preferences`;
  const ref = doc(db, 'users', uid, 'settings', 'preferences');
  try {
    const snap = await getDoc(ref);
    const cleanAccentColor: AccentColor = VALID_ACCENT_COLORS.has(prefs.accentColor)
      ? prefs.accentColor
      : 'violet';
    const cleanCustomHex = isValidHexColor(prefs.customAccentHex)
      ? prefs.customAccentHex.toUpperCase()
      : DEFAULT_CUSTOM_ACCENT_HEX;
    const cleanSecondaryHex =
      prefs.customSecondaryHex === 'auto' || !prefs.customSecondaryHex
        ? 'auto'
        : isValidHexColor(prefs.customSecondaryHex)
        ? prefs.customSecondaryHex.toUpperCase()
        : DEFAULT_SECONDARY_HEX;
    const cleanIntensity = clampIntensity(prefs.accentIntensity);
    const cleanGlow: AccentGlow =
      prefs.accentGlow && VALID_ACCENT_GLOWS.has(prefs.accentGlow)
        ? prefs.accentGlow
        : DEFAULT_ACCENT_GLOW;

    const payload = {
      userId: uid,
      appLanguage: prefs.appLanguage,
      theme: prefs.theme,
      accentColor: cleanAccentColor,
      customAccentHex: cleanCustomHex,
      customSecondaryHex: cleanSecondaryHex,
      accentIntensity: cleanIntensity,
      accentGlow: cleanGlow,
      persona: prefs.persona,
      responseTone: prefs.responseTone,
      responseLength: prefs.responseLength,
      preferredDialect: prefs.preferredDialect,
      voiceTone: sanitizeVoiceTone(prefs.voiceTone),
      voiceEffect: sanitizeVoiceEffect(prefs.voiceEffect),
      voicePitch: clampVoicePitch(prefs.voicePitch),
      voiceReverb: clampVoiceReverb(prefs.voiceReverb),
      voiceSoundEffects:
        typeof prefs.voiceSoundEffects === 'boolean'
          ? prefs.voiceSoundEffects
          : DEFAULT_VOICE_SOUND_EFFECTS,
      autoRead: prefs.autoRead,
      playbackRate: sanitizePlaybackRate(prefs.playbackRate),
      voiceVolume: clampVoiceVolume(prefs.voiceVolume),
      zenMode: prefs.zenMode,
      sendOnEnter: prefs.sendOnEnter,
      showThinkingIndicator: prefs.showThinkingIndicator,
      enableWebSearchByDefault: prefs.enableWebSearchByDefault,
      autoCompressImages: prefs.autoCompressImages,
      autoSummarizeUploads: prefs.autoSummarizeUploads,
      memoryEnabled: prefs.memoryEnabled,
      notificationsEnabled: prefs.notificationsEnabled,
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeConversations(
  uid: string,
  onData: (conversations: Conversation[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/conversations`;
  const q = query(collection(db, 'users', uid, 'conversations'), where('userId', '==', uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: Conversation[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          userId: String(data.userId ?? uid),
          title: String(data.title ?? 'محادثة جديدة'),
          reasoningMode: (data.reasoningMode as ReasoningMode) ?? 'balanced',
          messageCount: typeof data.messageCount === 'number' ? data.messageCount : 0,
          isPinned: data.isPinned === true,
          isArchived: data.isArchived === true,
          projectId: typeof data.projectId === 'string' && data.projectId ? data.projectId : undefined,
          summary: typeof data.summary === 'string' && data.summary ? data.summary : undefined,
          createdAtMs: toMillis(data.createdAt),
          updatedAtMs: toMillis(data.updatedAt),
        };
      });
      list.sort((a, b) => {
        if (Boolean(a.isPinned) !== Boolean(b.isPinned)) {
          return a.isPinned ? -1 : 1;
        }
        return b.updatedAtMs - a.updatedAtMs;
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeMessages(
  uid: string,
  conversationId: string,
  onData: (messages: ChatMessage[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/conversations/${conversationId}/messages`;
  const q = query(
    collection(db, 'users', uid, 'conversations', conversationId, 'messages'),
    where('userId', '==', uid),
    where('conversationId', '==', conversationId)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: ChatMessage[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        const rawFeedback = data.feedback;
        const feedback: MessageFeedback | undefined =
          rawFeedback === 'like' || rawFeedback === 'dislike' || rawFeedback === 'none'
            ? rawFeedback
            : undefined;
        return {
          id: docSnap.id,
          userId: String(data.userId ?? uid),
          conversationId: String(data.conversationId ?? conversationId),
          role: (data.role as MessageRole) ?? 'user',
          content: String(data.content ?? ''),
          attachments: parseAttachmentsMeta(data.attachmentsJson),
          sources: parseSources(data.sourcesJson),
          feedback,
          editedAtMs: data.editedAt ? toMillis(data.editedAt) : undefined,
          orderIndex: typeof data.orderIndex === 'number' ? data.orderIndex : 0,
          createdAtMs: toMillis(data.createdAt),
        };
      });
      list.sort((a, b) => a.orderIndex - b.orderIndex || a.createdAtMs - b.createdAtMs);
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createConversationWithFirstMessage(params: {
  uid: string;
  conversationId: string;
  title: string;
  reasoningMode: ReasoningMode;
  projectId?: string;
  messageId: string;
  userContent: string;
  attachments?: ChatAttachmentMeta[];
}): Promise<void> {
  const {
    uid,
    conversationId,
    title,
    reasoningMode,
    projectId,
    messageId,
    userContent,
    attachments,
  } = params;
  const path = `users/${uid}/conversations/${conversationId}`;
  const cleanTitle = sanitizeTitle(title);
  const cleanContent = sanitizeContent(userContent);
  if (!cleanContent) return;

  try {
    const batch = writeBatch(db);
    const convRef = doc(db, 'users', uid, 'conversations', conversationId);
    const msgRef = doc(db, 'users', uid, 'conversations', conversationId, 'messages', messageId);

    const convPayload: Record<string, unknown> = {
      userId: uid,
      title: cleanTitle,
      reasoningMode,
      messageCount: 1,
      isPinned: false,
      isArchived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (projectId) {
      convPayload.projectId = projectId.slice(0, 128);
    }
    batch.set(convRef, convPayload);

    const msgPayload: Record<string, unknown> = {
      userId: uid,
      conversationId,
      role: 'user',
      content: cleanContent,
      orderIndex: 0,
      createdAt: serverTimestamp(),
    };
    const attachmentsJson = serializeAttachmentsMeta(attachments);
    if (attachmentsJson) {
      msgPayload.attachmentsJson = attachmentsJson;
    }

    batch.set(msgRef, msgPayload);

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function appendMessageToConversation(params: {
  uid: string;
  conversationId: string;
  messageId: string;
  role: MessageRole;
  content: string;
  attachments?: ChatAttachmentMeta[];
  sources?: WebSearchSource[];
  orderIndex: number;
  nextMessageCount: number;
}): Promise<void> {
  const {
    uid,
    conversationId,
    messageId,
    role,
    content,
    attachments,
    sources,
    orderIndex,
    nextMessageCount,
  } = params;
  const path = `users/${uid}/conversations/${conversationId}/messages/${messageId}`;
  const cleanContent = sanitizeContent(content);
  if (!cleanContent) return;

  try {
    const batch = writeBatch(db);
    const convRef = doc(db, 'users', uid, 'conversations', conversationId);
    const msgRef = doc(db, 'users', uid, 'conversations', conversationId, 'messages', messageId);

    const msgPayload: Record<string, unknown> = {
      userId: uid,
      conversationId,
      role,
      content: cleanContent,
      orderIndex,
      createdAt: serverTimestamp(),
    };
    const attachmentsJson = serializeAttachmentsMeta(attachments);
    if (attachmentsJson) {
      msgPayload.attachmentsJson = attachmentsJson;
    }
    const sourcesJson = serializeSources(sources);
    if (sourcesJson) {
      msgPayload.sourcesJson = sourcesJson;
    }

    batch.set(msgRef, msgPayload);

    batch.update(convRef, {
      messageCount: Math.min(2000, Math.max(0, nextMessageCount)),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateConversationTitle(
  uid: string,
  conversationId: string,
  title: string
): Promise<void> {
  const path = `users/${uid}/conversations/${conversationId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'conversations', conversationId), {
      title: sanitizeTitle(title),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateConversationReasoningMode(
  uid: string,
  conversationId: string,
  reasoningMode: ReasoningMode
): Promise<void> {
  const path = `users/${uid}/conversations/${conversationId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'conversations', conversationId), {
      reasoningMode,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateConversationPin(
  uid: string,
  conversationId: string,
  isPinned: boolean
): Promise<void> {
  const path = `users/${uid}/conversations/${conversationId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'conversations', conversationId), {
      isPinned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateConversationArchive(
  uid: string,
  conversationId: string,
  isArchived: boolean
): Promise<void> {
  const path = `users/${uid}/conversations/${conversationId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'conversations', conversationId), {
      isArchived,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateConversationProject(
  uid: string,
  conversationId: string,
  projectId: string
): Promise<void> {
  const path = `users/${uid}/conversations/${conversationId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'conversations', conversationId), {
      projectId: projectId.slice(0, 128),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateConversationSummary(
  uid: string,
  conversationId: string,
  summary: string
): Promise<void> {
  const path = `users/${uid}/conversations/${conversationId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'conversations', conversationId), {
      summary: summary.trim().slice(0, 2000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateMessageFeedback(
  uid: string,
  conversationId: string,
  messageId: string,
  feedback: MessageFeedback
): Promise<void> {
  const path = `users/${uid}/conversations/${conversationId}/messages/${messageId}`;
  try {
    await updateDoc(
      doc(db, 'users', uid, 'conversations', conversationId, 'messages', messageId),
      {
        feedback,
        feedbackUpdatedAt: serverTimestamp(),
      }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserMessageContent(
  uid: string,
  conversationId: string,
  messageId: string,
  content: string
): Promise<void> {
  const path = `users/${uid}/conversations/${conversationId}/messages/${messageId}`;
  const clean = sanitizeContent(content);
  if (!clean) return;
  try {
    await updateDoc(
      doc(db, 'users', uid, 'conversations', conversationId, 'messages', messageId),
      {
        content: clean,
        editedAt: serverTimestamp(),
      }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMessagesBatch(
  uid: string,
  conversationId: string,
  messageIds: string[],
  nextMessageCount: number
): Promise<void> {
  if (messageIds.length === 0) return;
  const path = `users/${uid}/conversations/${conversationId}/messages`;
  try {
    const batch = writeBatch(db);
    for (const msgId of messageIds) {
      batch.delete(doc(db, 'users', uid, 'conversations', conversationId, 'messages', msgId));
    }
    batch.update(doc(db, 'users', uid, 'conversations', conversationId), {
      messageCount: Math.min(2000, Math.max(0, nextMessageCount)),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteMessageFromConversation(
  uid: string,
  conversationId: string,
  messageId: string,
  nextMessageCount: number
): Promise<void> {
  const path = `users/${uid}/conversations/${conversationId}/messages/${messageId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', uid, 'conversations', conversationId, 'messages', messageId));
    batch.update(doc(db, 'users', uid, 'conversations', conversationId), {
      messageCount: Math.min(2000, Math.max(0, nextMessageCount)),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteConversationAndMessages(
  uid: string,
  conversationId: string
): Promise<void> {
  const path = `users/${uid}/conversations/${conversationId}`;
  try {
    const msgsQuery = query(
      collection(db, 'users', uid, 'conversations', conversationId, 'messages'),
      where('userId', '==', uid),
      where('conversationId', '==', conversationId)
    );
    const msgsSnap = await getDocs(msgsQuery);

    const refs = msgsSnap.docs.map((d) => d.ref);
    for (let i = 0; i < refs.length; i += 400) {
      const chunk = refs.slice(i, i + 400);
      const batch = writeBatch(db);
      chunk.forEach((ref) => batch.delete(ref));
      if (i + 400 >= refs.length) {
        batch.delete(doc(db, 'users', uid, 'conversations', conversationId));
      }
      await batch.commit();
    }

    if (refs.length === 0) {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'users', uid, 'conversations', conversationId));
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearAllUserConversations(
  uid: string,
  conversationIds: string[]
): Promise<void> {
  for (const convId of conversationIds) {
    await deleteConversationAndMessages(uid, convId);
  }
}

/* ==================== Projects ==================== */
export function subscribeProjects(
  uid: string,
  onData: (projects: Project[]) => void
): Unsubscribe {
  const q = query(collection(db, 'users', uid, 'projects'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list: Project[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: String(data.userId ?? uid),
          name: String(data.name ?? 'مشروع'),
          description: typeof data.description === 'string' ? data.description : undefined,
          instructions: typeof data.instructions === 'string' ? data.instructions : undefined,
          color: (data.color as ProjectColor) ?? 'violet',
          createdAtMs: toMillis(data.createdAt),
          updatedAtMs: toMillis(data.updatedAt),
        };
      });
      list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(list);
    },
    (err) => console.error('Projects subscription warning:', err)
  );
}

export async function createProject(params: {
  uid: string;
  name: string;
  description?: string;
  instructions?: string;
  color: ProjectColor;
}): Promise<string> {
  const id = createFirestoreId();
  const path = `users/${params.uid}/projects/${id}`;
  try {
    const payload: Record<string, unknown> = {
      userId: params.uid,
      name: params.name.trim().slice(0, 120) || 'مشروع جديد',
      color: params.color,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.description?.trim()) {
      payload.description = params.description.trim().slice(0, 600);
    }
    if (params.instructions?.trim()) {
      payload.instructions = params.instructions.trim().slice(0, 2000);
    }
    await setDoc(doc(db, 'users', params.uid, 'projects', id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
    return id;
  }
}

export async function updateProject(
  uid: string,
  projectId: string,
  updates: { name: string; description?: string; instructions?: string; color: ProjectColor }
): Promise<void> {
  const path = `users/${uid}/projects/${projectId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'projects', projectId), {
      name: updates.name.trim().slice(0, 120) || 'مشروع',
      description: (updates.description ?? '').trim().slice(0, 600),
      instructions: (updates.instructions ?? '').trim().slice(0, 2000),
      color: updates.color,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProject(uid: string, projectId: string): Promise<void> {
  const path = `users/${uid}/projects/${projectId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'projects', projectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/* ==================== Smart Memory ==================== */
export function subscribeMemories(
  uid: string,
  onData: (memories: MemoryItem[]) => void
): Unsubscribe {
  const q = query(collection(db, 'users', uid, 'memories'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list: MemoryItem[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: String(data.userId ?? uid),
          scope: (data.scope as MemoryScope) ?? 'global',
          scopeId: String(data.scopeId ?? 'global'),
          category: (data.category as MemoryCategory) ?? 'fact',
          title: String(data.title ?? ''),
          content: String(data.content ?? ''),
          isActive: data.isActive !== false,
          createdAtMs: toMillis(data.createdAt),
          updatedAtMs: toMillis(data.updatedAt),
        };
      });
      list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(list);
    },
    (err) => console.error('Memories subscription warning:', err)
  );
}

export async function createMemoryItem(params: {
  uid: string;
  scope: MemoryScope;
  scopeId: string;
  category: MemoryCategory;
  title: string;
  content: string;
}): Promise<string> {
  const id = createFirestoreId();
  const path = `users/${params.uid}/memories/${id}`;
  try {
    await setDoc(doc(db, 'users', params.uid, 'memories', id), {
      userId: params.uid,
      scope: params.scope,
      scopeId: params.scope === 'global' ? 'global' : params.scopeId.slice(0, 128) || 'global',
      category: params.category,
      title: params.title.trim().slice(0, 120) || 'معلومة محفوظة',
      content: params.content.trim().slice(0, 1500),
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
    return id;
  }
}

export async function updateMemoryItem(
  uid: string,
  memoryId: string,
  updates: {
    scope: MemoryScope;
    scopeId: string;
    category: MemoryCategory;
    title: string;
    content: string;
    isActive: boolean;
  }
): Promise<void> {
  const path = `users/${uid}/memories/${memoryId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'memories', memoryId), {
      scope: updates.scope,
      scopeId: updates.scope === 'global' ? 'global' : updates.scopeId.slice(0, 128) || 'global',
      category: updates.category,
      title: updates.title.trim().slice(0, 120) || 'معلومة',
      content: updates.content.trim().slice(0, 1500),
      isActive: updates.isActive,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMemoryItem(uid: string, memoryId: string): Promise<void> {
  const path = `users/${uid}/memories/${memoryId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'memories', memoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/* ==================== Library & Saved Files ==================== */
export function subscribeSavedItems(
  uid: string,
  onData: (items: SavedItem[]) => void
): Unsubscribe {
  const q = query(collection(db, 'users', uid, 'library'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list: SavedItem[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: String(data.userId ?? uid),
          kind: (data.kind as SavedItemKind) ?? 'note',
          format: (data.format as SavedItemFormat) ?? 'txt',
          title: String(data.title ?? ''),
          content: String(data.content ?? ''),
          sourceConversationId:
            typeof data.sourceConversationId === 'string' ? data.sourceConversationId : undefined,
          createdAtMs: toMillis(data.createdAt),
          updatedAtMs: toMillis(data.updatedAt),
        };
      });
      list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(list);
    },
    (err) => console.error('Library subscription warning:', err)
  );
}

export async function createSavedItem(params: {
  uid: string;
  kind: SavedItemKind;
  format: SavedItemFormat;
  title: string;
  content: string;
  sourceConversationId?: string;
}): Promise<string> {
  const id = createFirestoreId();
  const path = `users/${params.uid}/library/${id}`;
  try {
    const payload: Record<string, unknown> = {
      userId: params.uid,
      kind: params.kind,
      format: params.format,
      title: params.title.trim().slice(0, 160) || 'عنصر محفوظ',
      content: params.content.trim().slice(0, MAX_CONTENT_LENGTH),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.sourceConversationId) {
      payload.sourceConversationId = params.sourceConversationId.slice(0, 128);
    }
    await setDoc(doc(db, 'users', params.uid, 'library', id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
    return id;
  }
}

export async function deleteSavedItem(uid: string, itemId: string): Promise<void> {
  const path = `users/${uid}/library/${itemId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'library', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/* ==================== Full Account & Data Deletion ==================== */
export async function deleteAllUserDataAndAccount(
  user: User,
  conversationIds: string[]
): Promise<'DELETED' | 'REAUTH_REQUIRED'> {
  const uid = user.uid;
  await clearAllUserConversations(uid, conversationIds);

  const subCollections = ['projects', 'memories', 'library'] as const;
  for (const colName of subCollections) {
    const snap = await getDocs(
      query(collection(db, 'users', uid, colName), where('userId', '==', uid))
    );
    if (!snap.empty) {
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  }

  try {
    await deleteDoc(doc(db, 'users', uid, 'settings', 'preferences'));
  } catch {
    // Ignore if absent
  }

  try {
    await deleteDoc(doc(db, 'users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}`);
  }

  try {
    await deleteUser(user);
    return 'DELETED';
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code: unknown }).code)
        : '';
    if (code === 'auth/requires-recent-login') {
      return 'REAUTH_REQUIRED';
    }
    throw err;
  }
}
