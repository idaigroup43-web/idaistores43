import React, { useEffect, useRef } from 'react';
import {
  Bold,
  Highlighter,
  Italic,
  List,
  ListOrdered,
  Underline,
} from 'lucide-react';
import { sanitizeRichHtml, stripHtmlToPlain } from '../utils/sanitizeHtml';

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  minHeightClass?: string;
  maxChars?: number;
}

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  value,
  onChange,
  placeholder = 'Describe the product and what makes it useful.',
  minHeightClass = 'min-h-[96px]',
  maxChars = 2500,
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastHtmlRef = useRef<string>(value || '');

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (value !== lastHtmlRef.current) {
      el.innerHTML = sanitizeRichHtml(value);
      lastHtmlRef.current = value;
    }
  }, [value]);

  const emitChange = () => {
    const el = editorRef.current;
    if (!el) return;
    const cleaned = sanitizeRichHtml(el.innerHTML);
    lastHtmlRef.current = cleaned;
    onChange(cleaned);
  };

  const exec = (cmd: string, arg?: string) => {
    editorRef.current?.focus();
    try {
      document.execCommand(cmd, false, arg);
    } catch {
      // ignore unsupported command
    }
    emitChange();
  };

  const applyHighlight = () => {
    editorRef.current?.focus();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
    const range = sel.getRangeAt(0);
    const parentMark = range.commonAncestorContainer.parentElement?.closest('mark');
    if (parentMark) {
      const textNode = document.createTextNode(parentMark.textContent || '');
      parentMark.replaceWith(textNode);
    } else {
      const mark = document.createElement('mark');
      try {
        range.surroundContents(mark);
      } catch {
        const frag = range.extractContents();
        mark.appendChild(frag);
        range.insertNode(mark);
      }
    }
    emitChange();
  };

  const applyFontSize = (px: string) => {
    editorRef.current?.focus();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
    const range = sel.getRangeAt(0);
    const span = document.createElement('span');
    span.style.fontSize = px;
    try {
      range.surroundContents(span);
    } catch {
      const frag = range.extractContents();
      span.appendChild(frag);
      range.insertNode(span);
    }
    emitChange();
  };

  const charCount = stripHtmlToPlain(value).length;

  return (
    <div className="border border-slate-300 rounded-xl overflow-hidden bg-white focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/15">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-200 bg-slate-50/70">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            title="Bold"
            onMouseDown={(e) => {
              e.preventDefault();
              exec('bold');
            }}
            className="w-7 h-7 rounded-md hover:bg-slate-200/70 text-slate-700 flex items-center justify-center cursor-pointer"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Italic"
            onMouseDown={(e) => {
              e.preventDefault();
              exec('italic');
            }}
            className="w-7 h-7 rounded-md hover:bg-slate-200/70 text-slate-700 flex items-center justify-center cursor-pointer"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Underline"
            onMouseDown={(e) => {
              e.preventDefault();
              exec('underline');
            }}
            className="w-7 h-7 rounded-md hover:bg-slate-200/70 text-slate-700 flex items-center justify-center cursor-pointer"
          >
            <Underline className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Highlight"
            onMouseDown={(e) => {
              e.preventDefault();
              applyHighlight();
            }}
            className="w-7 h-7 rounded-md hover:bg-amber-100 text-amber-700 flex items-center justify-center cursor-pointer"
          >
            <Highlighter className="w-3.5 h-3.5" />
          </button>

          <span className="w-px h-4 bg-slate-300 mx-1" aria-hidden="true" />

          <button
            type="button"
            title="Bullet List"
            onMouseDown={(e) => {
              e.preventDefault();
              exec('insertUnorderedList');
            }}
            className="w-7 h-7 rounded-md hover:bg-slate-200/70 text-slate-700 flex items-center justify-center cursor-pointer"
          >
            <List className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Numbered List"
            onMouseDown={(e) => {
              e.preventDefault();
              exec('insertOrderedList');
            }}
            className="w-7 h-7 rounded-md hover:bg-slate-200/70 text-slate-700 flex items-center justify-center cursor-pointer"
          >
            <ListOrdered className="w-3.5 h-3.5" />
          </button>

          <span className="w-px h-4 bg-slate-300 mx-1" aria-hidden="true" />

          <button
            type="button"
            title="Small text"
            onMouseDown={(e) => {
              e.preventDefault();
              applyFontSize('12px');
            }}
            className="px-1.5 h-7 rounded-md hover:bg-slate-200/70 text-[10px] font-bold text-slate-700 cursor-pointer"
          >
            A-
          </button>
          <button
            type="button"
            title="Normal text"
            onMouseDown={(e) => {
              e.preventDefault();
              applyFontSize('14px');
            }}
            className="px-1.5 h-7 rounded-md hover:bg-slate-200/70 text-xs font-bold text-slate-700 cursor-pointer"
          >
            A
          </button>
          <button
            type="button"
            title="Large text"
            onMouseDown={(e) => {
              e.preventDefault();
              applyFontSize('18px');
            }}
            className="px-1.5 h-7 rounded-md hover:bg-slate-200/70 text-sm font-bold text-slate-700 cursor-pointer"
          >
            A+
          </button>
        </div>

        <span
          className={`text-[11px] tabular-nums ${
            charCount > maxChars ? 'text-red-600 font-bold' : 'text-slate-400'
          }`}
        >
          {charCount}
        </span>
      </div>

      {/* Editable Area */}
      <div className="relative">
        {charCount === 0 && (
          <div className="pointer-events-none absolute top-3 left-3.5 text-xs text-slate-400">
            {placeholder}
          </div>
        )}
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          onInput={emitChange}
          onBlur={emitChange}
          className={`idai-prose w-full px-3.5 py-3 text-xs text-slate-800 focus:outline-none overflow-y-auto ${minHeightClass}`}
        />
      </div>
    </div>
  );
};
