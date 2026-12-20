export type MessageRole = 'user' | 'assistant';

export type MessageFeedback = 'like' | 'dislike' | 'none';

export type ReasoningMode = 'fast' | 'balanced' | 'deep';

export type VoiceTone =
  | 'calm'
  | 'formal'
  | 'friendly'
  | 'narrator'
  | 'energetic'
  | 'storyteller'
  | 'studio';

export type VoiceEffect = 'natural' | 'studio' | 'warm' | 'echo' | 'deep' | 'radio';

export type VoicePlaybackRate = 0.85 | 0.9 | 1 | 1.15 | 1.25;

export type AppLanguage = 'ar' | 'en';
export type ThemeMode = 'dark' | 'light';
export type AccentColor =
  | 'violet'
  | 'blue'
  | 'indigo'
  | 'cyan'
  | 'emerald'
  | 'rose'
  | 'amber'
  | 'custom';
export type AccentGlow = 'off' | 'subtle' | 'balanced' | 'vivid';
export type AssistantPersona = 'general' | 'academic' | 'developer' | 'creative' | 'executive';
export type ResponseTone = 'balanced' | 'formal' | 'friendly' | 'concise';
export type ResponseLength = 'short' | 'medium' | 'detailed';
export type PreferredDialect = 'auto' | 'fusha' | 'iraqi' | 'english';
export type WorkspaceSection = 'chat' | 'images' | 'documents' | 'codelab' | 'datalab' | 'library';

export type AttachmentKind = 'image' | 'pdf' | 'word' | 'excel' | 'text' | 'other';

export interface ChatAttachmentMeta {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: AttachmentKind;
  previewUrl?: string;
}

export interface PendingAttachment extends ChatAttachmentMeta {
  base64Data: string;
}

export interface WebSearchSource {
  title: string;
  url: string;
}

export interface VoiceSettings {
  tone: VoiceTone;
  autoRead: boolean;
  playbackRate: VoicePlaybackRate;
  voiceVolume: number;
  zenMode: boolean;
  voiceEffect?: VoiceEffect;
  voicePitch?: number;
  voiceReverb?: number;
  voiceSoundEffects?: boolean;
}

export interface UserPreferences {
  appLanguage: AppLanguage;
  theme: ThemeMode;
  accentColor: AccentColor;
  customAccentHex?: string;
  customSecondaryHex?: string;
  accentIntensity?: number;
  accentGlow?: AccentGlow;
  persona: AssistantPersona;
  responseTone: ResponseTone;
  responseLength: ResponseLength;
  preferredDialect: PreferredDialect;
  voiceTone: VoiceTone;
  voiceEffect?: VoiceEffect;
  voicePitch?: number;
  voiceReverb?: number;
  voiceSoundEffects?: boolean;
  autoRead: boolean;
  playbackRate: VoicePlaybackRate;
  voiceVolume: number;
  zenMode: boolean;
  sendOnEnter: boolean;
  showThinkingIndicator: boolean;
  enableWebSearchByDefault: boolean;
  autoCompressImages: boolean;
  autoSummarizeUploads: boolean;
  memoryEnabled: boolean;
  notificationsEnabled: boolean;
}

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  appLanguage: 'ar',
  theme: 'dark',
  accentColor: 'violet',
  customAccentHex: '#7C3AED',
  customSecondaryHex: 'auto',
  accentIntensity: 100,
  accentGlow: 'balanced',
  persona: 'general',
  responseTone: 'balanced',
  responseLength: 'medium',
  preferredDialect: 'auto',
  voiceTone: 'calm',
  voiceEffect: 'natural',
  voicePitch: 0,
  voiceReverb: 0,
  voiceSoundEffects: true,
  autoRead: false,
  playbackRate: 1,
  voiceVolume: 0.9,
  zenMode: false,
  sendOnEnter: true,
  showThinkingIndicator: true,
  enableWebSearchByDefault: false,
  autoCompressImages: true,
  autoSummarizeUploads: true,
  memoryEnabled: true,
  notificationsEnabled: true,
};

export interface ChatMessage {
  id: string;
  userId: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  attachments?: ChatAttachmentMeta[];
  sources?: WebSearchSource[];
  feedback?: MessageFeedback;
  editedAtMs?: number;
  orderIndex: number;
  createdAtMs: number;
  isStreaming?: boolean;
}

export interface Conversation {
  id: string;
  userId: string;
  title: string;
  reasoningMode: ReasoningMode;
  messageCount: number;
  isPinned?: boolean;
  isArchived?: boolean;
  projectId?: string;
  summary?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type ProjectColor = 'violet' | 'blue' | 'indigo' | 'emerald' | 'amber';

export interface Project {
  id: string;
  userId: string;
  name: string;
  description?: string;
  instructions?: string;
  color: ProjectColor;
  createdAtMs: number;
  updatedAtMs: number;
}

export type MemoryScope = 'global' | 'project' | 'conversation';
export type MemoryCategory = 'preference' | 'fact' | 'project' | 'style';

export interface MemoryItem {
  id: string;
  userId: string;
  scope: MemoryScope;
  scopeId: string;
  category: MemoryCategory;
  title: string;
  content: string;
  isActive: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export type SavedItemKind = 'note' | 'code' | 'document' | 'data_report';
export type SavedItemFormat = 'txt' | 'md' | 'docx' | 'pdf' | 'xlsx' | 'pptx' | 'csv' | 'code';

export interface SavedItem {
  id: string;
  userId: string;
  kind: SavedItemKind;
  format: SavedItemFormat;
  title: string;
  content: string;
  sourceConversationId?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface StarterPrompt {
  id: string;
  title: string;
  category: string;
  prompt: string;
}
