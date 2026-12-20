import type { ChatMessage, Conversation } from '../types/chat';
import { MarkdownRenderer } from './MarkdownRenderer';
import { RavenLogo } from './RavenLogo';

interface PrintTranscriptProps {
  conversation: Conversation | null;
  messages: ChatMessage[];
  userLabel: string;
}

function formatArabicDateTime(ms: number): string {
  try {
    return new Intl.DateTimeFormat('ar-SA', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString();
  }
}

export function PrintTranscript({ conversation, messages, userLabel }: PrintTranscriptProps) {
  if (messages.length === 0) return null;

  return (
    <div dir="rtl" className="hidden print:block bg-white text-slate-900 p-2 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-300 pb-4">
        <div className="flex items-center gap-3">
          <RavenLogo size={38} />
          <div>
            <h1 className="font-display text-xl font-bold text-slate-950">
              {conversation?.title || 'محادثة RAVEN'}
            </h1>
            <p className="text-xs text-slate-600">
              RAVEN من NOVA AI · {userLabel} · {formatArabicDateTime(Date.now())}
            </p>
          </div>
        </div>
        <div className="text-xs text-slate-500 tabular-nums">
          {messages.length} رسالة
        </div>
      </div>

      {/* Messages */}
      <div className="space-y-5">
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          return (
            <div
              key={msg.id}
              dir={isUser ? 'ltr' : 'rtl'}
              className="w-full flex justify-start"
            >
              <article
                dir="rtl"
                className={`w-full max-w-[90%] border rounded-xl p-4 break-inside-avoid space-y-2 text-right ${
                  isUser ? 'border-blue-200 bg-blue-50/40' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-center justify-between text-xs text-slate-500 border-b border-slate-100 pb-2">
                  <span className="font-semibold text-slate-900">
                    {isUser ? 'المستخدم' : 'RAVEN · NOVA AI'}
                  </span>
                  <span className="tabular-nums">{formatArabicDateTime(msg.createdAtMs)}</span>
                </div>
                {msg.attachments && msg.attachments.length > 0 && (
                  <p className="text-xs text-slate-500">
                    مرفقات: {msg.attachments.map((a) => a.name).join('، ')}
                  </p>
                )}
                {isUser ? (
                  <p
                    dir="rtl"
                    className="text-[15px] leading-relaxed text-slate-900 whitespace-pre-wrap text-right"
                  >
                    {msg.content}
                  </p>
                ) : (
                  <MarkdownRenderer content={msg.content} variant="print" />
                )}
              </article>
            </div>
          );
        })}
      </div>
    </div>
  );
}
