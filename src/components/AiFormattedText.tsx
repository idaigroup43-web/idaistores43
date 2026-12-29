import React from 'react';

interface AiFormattedTextProps {
  text: string;
  isUser?: boolean;
}

/**
 * Safely renders flexible, expressive AI formatting using pure React nodes (no HTML injection):
 * - Headings: # / ## / ### (larger & smaller emphasized titles)
 * - Bold: **text**
 * - Italic / tilted: *text* or _text_
 * - Highlighted wording: ==text==
 * - Inline code / Order ID pill: `ORD-123`
 * - Bullet lists: - item / • item / * item
 * - Emojis natively supported
 */
function renderInlineTokens(raw: string, keyPrefix: string, isUser: boolean): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|==[^=]+==|`[^`]+`|\*[^*\n]+\*|(?<!\w)_[^_\n]+_(?!\w))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(raw.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${idx++}`;

    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      tokens.push(
        <strong key={key} className="font-bold">
          {renderInlineTokens(token.slice(2, -2), `${key}-b`, isUser)}
        </strong>
      );
    } else if (token.startsWith('==') && token.endsWith('==') && token.length > 4) {
      tokens.push(
        <mark
          key={key}
          className={
            isUser
              ? 'bg-white/25 text-white px-1 py-0.5 rounded-sm font-semibold'
              : 'bg-[#fde68a]/85 text-[#1c1c1a] px-1 py-0.5 rounded-sm font-semibold'
          }
        >
          {token.slice(2, -2)}
        </mark>
      );
    } else if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      tokens.push(
        <code
          key={key}
          className={
            isUser
              ? 'px-1.5 py-0.5 rounded bg-white/20 text-white font-mono text-[11px] font-semibold'
              : 'px-1.5 py-0.5 rounded bg-[#f1f4ea] border border-[#d6dfc6] text-[#33461a] font-mono text-[11px] font-semibold'
          }
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (
      ((token.startsWith('*') && token.endsWith('*')) ||
        (token.startsWith('_') && token.endsWith('_'))) &&
      token.length > 2
    ) {
      tokens.push(
        <em key={key} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else {
      tokens.push(token);
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < raw.length) {
    tokens.push(raw.slice(lastIndex));
  }
  return tokens;
}

export const AiFormattedText: React.FC<AiFormattedTextProps> = ({ text, isUser = false }) => {
  if (!text) return null;
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyBase: string) => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={`ul-${keyBase}`} className="list-disc pl-4 space-y-0.5 my-1">
        {listItems.map((li, i) => (
          <li key={`${keyBase}-li-${i}`} className="leading-relaxed">
            {renderInlineTokens(li, `${keyBase}-li-${i}`, isUser)}
          </li>
        ))}
      </ul>
    );
    listItems = [];
  };

  lines.forEach((rawLine, index) => {
    const trimmed = rawLine.trim();

    if (/^[-•*]\s+/.test(trimmed)) {
      listItems.push(trimmed.replace(/^[-•*]\s+/, ''));
      return;
    }

    flushList(`l-${index}`);

    if (!trimmed) {
      if (index > 0 && index < lines.length - 1) {
        blocks.push(<div key={`sp-${index}`} className="h-1.5" />);
      }
      return;
    }

    if (/^###\s+/.test(trimmed)) {
      blocks.push(
        <div key={`h3-${index}`} className="text-[12.5px] font-bold tracking-tight mt-1 mb-0.5">
          {renderInlineTokens(trimmed.replace(/^###\s+/, ''), `h3-${index}`, isUser)}
        </div>
      );
      return;
    }
    if (/^##\s+/.test(trimmed)) {
      blocks.push(
        <div key={`h2-${index}`} className="text-[13.5px] font-extrabold tracking-tight mt-1 mb-0.5">
          {renderInlineTokens(trimmed.replace(/^##\s+/, ''), `h2-${index}`, isUser)}
        </div>
      );
      return;
    }
    if (/^#\s+/.test(trimmed)) {
      blocks.push(
        <div key={`h1-${index}`} className="text-[14.5px] font-extrabold tracking-tight mt-1 mb-1">
          {renderInlineTokens(trimmed.replace(/^#\s+/, ''), `h1-${index}`, isUser)}
        </div>
      );
      return;
    }
    if (/^-#\s+/.test(trimmed) || /^small:\s*/i.test(trimmed)) {
      blocks.push(
        <div key={`sm-${index}`} className="text-[10.5px] opacity-80 leading-snug">
          {renderInlineTokens(trimmed.replace(/^(?:-#\s+|small:\s*)/i, ''), `sm-${index}`, isUser)}
        </div>
      );
      return;
    }

    blocks.push(
      <p key={`p-${index}`} className="leading-relaxed">
        {renderInlineTokens(rawLine, `p-${index}`, isUser)}
      </p>
    );
  });

  flushList('end');

  return <div className="space-y-0.5 break-words">{blocks}</div>;
};
