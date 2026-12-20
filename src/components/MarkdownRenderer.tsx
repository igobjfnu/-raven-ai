import { isValidElement, useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import remarkGfm from 'remark-gfm';
import { Check, Copy, WrapText } from 'lucide-react';

function extractPlainText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractPlainText).join('');
  }
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractPlainText(node.props.children);
  }
  return '';
}

function extractCodeLanguage(node: ReactNode): string {
  if (isValidElement<{ className?: string }>(node)) {
    const cls = node.props.className || '';
    const match = /language-([\w-]+)/.exec(cls);
    if (match?.[1]) return match[1];
  }
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = extractCodeLanguage(child);
      if (found) return found;
    }
  }
  return '';
}

interface CodeBlockFrameProps {
  children?: ReactNode;
  isPrint: boolean;
  zenMode: boolean;
}

function CodeBlockFrame({ children, isPrint, zenMode }: CodeBlockFrameProps) {
  const [copied, setCopied] = useState(false);
  const [wrapLines, setWrapLines] = useState(false);

  const plainCode = extractPlainText(children).replace(/\n$/, '');
  const language = extractCodeLanguage(children);
  const lineCount = plainCode ? plainCode.split('\n').length : 0;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(plainCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  if (isPrint) {
    return (
      <pre
        dir="ltr"
        className="my-3 p-3.5 rounded-lg bg-slate-100 border border-slate-300 text-xs font-mono-code text-slate-900 overflow-x-auto whitespace-pre-wrap"
      >
        {children}
      </pre>
    );
  }

  return (
    <div
      dir="ltr"
      className="my-4 rounded-xl overflow-hidden border border-[#1E2E4E] bg-[#060B16]"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-2 bg-[#0B1326] border-b border-[#1A2845] text-xs text-slate-400">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono-code lowercase text-blue-300 font-medium">
            {language || 'code'}
          </span>
          {lineCount > 1 && (
            <>
              <span aria-hidden="true">·</span>
              <span dir="rtl" className="text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                {lineCount} سطر
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setWrapLines((v) => !v)}
            aria-pressed={wrapLines}
            title="تبديل التفاف الأسطر"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] transition-colors whitespace-nowrap shrink-0 ${
              wrapLines
                ? 'bg-[#16274D] text-blue-200'
                : 'text-slate-400 hover:bg-[#162342] hover:text-white'
            }`}
          >
            <WrapText className="w-3.5 h-3.5" />
            <span>التفاف</span>
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md hover:bg-[#162342] text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-blue-400" />
                <span>تم النسخ</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>نسخ الكود</span>
              </>
            )}
          </button>
        </div>
      </div>

      <pre
        className={`p-4 overflow-x-auto font-mono-code text-slate-100 raven-scroll [&_code]:bg-transparent [&_code]:border-0 [&_code]:p-0 [&_code]:text-inherit [&_code]:rounded-none ${
          zenMode ? 'text-[14px] leading-[1.75]' : 'text-[13px] leading-[1.65]'
        } ${
          wrapLines ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
        }`}
      >
        {children}
      </pre>
    </div>
  );
}

function isSafeUrl(href?: string): boolean {
  if (!href) return false;
  try {
    const parsed = new URL(href, window.location.origin);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

interface MarkdownRendererProps {
  content: string;
  variant?: 'dark' | 'print';
  zenMode?: boolean;
}

export function MarkdownRenderer({
  content,
  variant = 'dark',
  zenMode = false,
}: MarkdownRendererProps) {
  const isPrint = variant === 'print';
  const isZen = zenMode && !isPrint;

  return (
    <div
      dir="rtl"
      className={`text-right break-words ${
        isZen
          ? 'text-[18px] sm:text-[19px] leading-[1.95] space-y-4'
          : 'text-[15px] leading-[1.75] space-y-3'
      } ${
        isPrint ? 'text-slate-900' : 'text-slate-100'
      }`}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeHighlight]}
        components={{
          h1: ({ children }: { children?: ReactNode }) => (
            <h1
              className={`font-display font-bold mt-5 mb-2 pb-1.5 border-b ${
                isZen ? 'text-2xl' : 'text-xl'
              } ${
                isPrint ? 'text-slate-950 border-slate-200' : 'text-white border-[#172442]'
              }`}
            >
              {children}
            </h1>
          ),
          h2: ({ children }: { children?: ReactNode }) => (
            <h2
              className={`font-display font-bold mt-4 mb-2 ${
                isZen ? 'text-xl' : 'text-lg'
              } ${
                isPrint ? 'text-slate-900' : 'text-white'
              }`}
            >
              {children}
            </h2>
          ),
          h3: ({ children }: { children?: ReactNode }) => (
            <h3
              className={`font-display font-semibold mt-3.5 mb-1.5 ${
                isZen ? 'text-lg' : 'text-base'
              } ${
                isPrint ? 'text-slate-900' : 'text-blue-200'
              }`}
            >
              {children}
            </h3>
          ),
          h4: ({ children }: { children?: ReactNode }) => (
            <h4
              className={`font-display font-semibold mt-3 mb-1 ${
                isZen ? 'text-base' : 'text-sm'
              } ${
                isPrint ? 'text-slate-800' : 'text-blue-300'
              }`}
            >
              {children}
            </h4>
          ),
          p: ({ children }: { children?: ReactNode }) => (
            <p className={isZen ? 'leading-[1.95]' : 'leading-[1.75]'}>{children}</p>
          ),
          strong: ({ children }: { children?: ReactNode }) => (
            <strong className={`font-semibold ${isPrint ? 'text-slate-950' : 'text-white'}`}>
              {children}
            </strong>
          ),
          em: ({ children }: { children?: ReactNode }) => (
            <em className={`italic ${isPrint ? 'text-slate-800' : 'text-blue-100'}`}>
              {children}
            </em>
          ),
          del: ({ children }: { children?: ReactNode }) => (
            <del className="line-through opacity-70">{children}</del>
          ),
          hr: () => (
            <hr className={`my-4 border-0 border-t ${isPrint ? 'border-slate-300' : 'border-[#1A2847]'}`} />
          ),
          ul: ({ className, children }: { className?: string; children?: ReactNode }) => {
            const isTaskList = className?.includes('contains-task-list');
            return (
              <ul
                className={`${
                  isTaskList ? 'list-none ps-1' : 'list-disc ps-6 marker:text-blue-400'
                } space-y-1.5 my-2.5`}
              >
                {children}
              </ul>
            );
          },
          ol: ({ children }: { children?: ReactNode }) => (
            <ol className="list-decimal ps-6 marker:text-blue-400 marker:font-medium space-y-1.5 my-2.5">
              {children}
            </ol>
          ),
          li: ({ className, children }: { className?: string; children?: ReactNode }) => {
            const isTaskItem = className?.includes('task-list-item');
            return (
              <li
                className={`${isZen ? 'leading-[1.95]' : 'leading-[1.75]'} ${
                  isTaskItem ? 'flex items-start gap-2.5' : ''
                }`}
              >
                {children}
              </li>
            );
          },
          input: ({ checked, type }: { checked?: boolean; type?: string }) => {
            if (type !== 'checkbox') return null;
            return (
              <input
                type="checkbox"
                checked={Boolean(checked)}
                readOnly
                aria-label={checked ? 'مهمة مكتملة' : 'مهمة غير مكتملة'}
                className="mt-1.5 h-4 w-4 rounded border-[#274075] bg-[#0B1326] accent-blue-500 shrink-0"
              />
            );
          },
          blockquote: ({ children }: { children?: ReactNode }) => (
            <blockquote
              className={`my-3 rounded-xl px-4 py-3 border ${
                isZen ? 'text-base leading-[1.85]' : 'text-sm leading-relaxed'
              } ${
                isPrint
                  ? 'bg-slate-50 border-slate-200 text-slate-700'
                  : 'bg-[#0A1328] border-[#1E3159] text-slate-300'
              }`}
            >
              {children}
            </blockquote>
          ),
          a: ({ href, children }: { href?: string; children?: ReactNode }) => {
            if (!isSafeUrl(href)) {
              return <span>{children}</span>;
            }
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className={`underline underline-offset-4 ${
                  isPrint ? 'text-blue-700' : 'text-blue-400 hover:text-blue-300'
                }`}
              >
                {children}
              </a>
            );
          },
          table: ({ children }: { children?: ReactNode }) => (
            <div
              className={`my-4 overflow-x-auto rounded-xl border ${
                isPrint ? 'border-slate-300' : 'border-[#1E2E4E]'
              }`}
            >
              <table className={`w-full text-right border-collapse ${isZen ? 'text-base' : 'text-sm'}`}>
                {children}
              </table>
            </div>
          ),
          thead: ({ children }: { children?: ReactNode }) => (
            <thead
              className={
                isPrint
                  ? 'bg-slate-100 text-slate-900'
                  : 'bg-[#0E1832] text-blue-200'
              }
            >
              {children}
            </thead>
          ),
          tbody: ({ children }: { children?: ReactNode }) => (
            <tbody className="divide-y divide-[#15223D]">{children}</tbody>
          ),
          tr: ({ children }: { children?: ReactNode }) => (
            <tr
              className={
                isPrint
                  ? 'even:bg-slate-50/70'
                  : 'even:bg-[#080F1F] hover:bg-[#0D1833]/75 transition-colors'
              }
            >
              {children}
            </tr>
          ),
          th: ({ children }: { children?: ReactNode }) => (
            <th
              className={`px-3.5 py-2.5 font-semibold border-b whitespace-nowrap ${
                isPrint ? 'border-slate-300' : 'border-[#1E2E4E]'
              }`}
            >
              {children}
            </th>
          ),
          td: ({ children }: { children?: ReactNode }) => (
            <td
              className={`px-3.5 py-2.5 border-b align-top ${
                isPrint ? 'border-slate-200' : 'border-[#15223D]'
              }`}
            >
              {children}
            </td>
          ),
          pre: ({ children }: { children?: ReactNode }) => (
            <CodeBlockFrame isPrint={isPrint} zenMode={isZen}>
              {children}
            </CodeBlockFrame>
          ),
          code: ({ className, children }: { className?: string; children?: ReactNode }) => {
            const isFencedBlock = Boolean(
              className && (className.includes('hljs') || className.includes('language-'))
            );

            if (isFencedBlock) {
              return <code className={className}>{children}</code>;
            }

            return (
              <code
                dir="ltr"
                className={`font-mono-code text-[0.875em] px-1.5 py-0.5 rounded-md ${
                  isPrint
                    ? 'bg-slate-100 text-slate-900 border border-slate-200'
                    : 'bg-[#0F1B36] text-blue-300 border border-[#1E2F54]'
                }`}
              >
                {children}
              </code>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
