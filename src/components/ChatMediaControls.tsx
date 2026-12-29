import React, { useRef, useState } from 'react';
import { Download, FileText, ImageOff, Loader2, Mic, Paperclip, Square, Trash2, X } from 'lucide-react';
import type { StoreChatMessage } from '../services/publicStoreService';
import { readAndCompressImageFile } from '../utils/imageCompress';
import { uploadFileToFirebaseStorage } from '../services/storageUploadService';

export interface UploadedChatAttachment {
  url: string;
  filename: string;
  mimeType: string;
  size: number;
}

export interface RecordedVoicePayload {
  blob: Blob;
  dataUrl: string;
  mimeType: string;
  durationSec: number;
}

const MAX_FIRESTORE_MEDIA_URL_CHARS = 730000;
const MAX_DIRECT_DOC_BYTES = 520 * 1024;

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(blob);
  });
}

export function formatBytesCompact(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDurationSec(sec?: number): string {
  const s = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export async function uploadChatMediaToServer(params: {
  dataUrl: string;
  filename: string;
  mimeType: string;
  senderRole: 'customer' | 'owner';
}): Promise<UploadedChatAttachment> {
  const res = await fetch('/api/store/chats/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    url?: string;
    filename?: string;
    mimeType?: string;
    size?: number;
    error?: string;
  };
  if (!res.ok || !data.ok || !data.url) {
    throw new Error(data.error || 'File upload failed.');
  }
  return {
    url: data.url,
    filename: data.filename || params.filename,
    mimeType: data.mimeType || params.mimeType,
    size: Number(data.size) || 0,
  };
}

/**
 * Prepares a voice note for permanent Firestore storage so it survives restarts/redeploys.
 * Falls back to server upload only if larger than Firestore's per-document limit.
 */
export async function preparePersistentVoiceNote(
  voice: RecordedVoicePayload,
  senderRole: 'customer' | 'owner'
): Promise<{ url: string; durationSec: number }> {
  const cleanMime = (voice.mimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
  const normalizedDataUrl = voice.dataUrl.startsWith('data:audio/')
    ? voice.dataUrl.replace(/^data:audio\/[^;]+;/i, `data:${cleanMime};`)
    : voice.dataUrl;
  if (normalizedDataUrl.length <= MAX_FIRESTORE_MEDIA_URL_CHARS) {
    return { url: normalizedDataUrl, durationSec: voice.durationSec };
  }
  const uploaded = await uploadChatMediaToServer({
    dataUrl: normalizedDataUrl,
    filename: `voice_${Date.now()}.webm`,
    mimeType: cleanMime,
    senderRole,
  });
  return { url: uploaded.url, durationSec: voice.durationSec };
}

/**
 * Prepares an image or document for permanent Firestore storage:
 * - Images are compressed to a crisp JPEG data URL (~100-180 KB) stored directly in Firestore.
 * - Documents up to 520 KB (PDF, XLSX, DOCX, TXT, etc.) are stored directly in Firestore.
 * - Larger documents (520 KB - 5 MB) fall back to server upload.
 */
export async function preparePersistentChatFile(
  file: File,
  senderRole: 'customer' | 'owner',
  storeSlug = 'mybusiness'
): Promise<UploadedChatAttachment> {
  // Primary: upload directly to Firebase Storage for tiny Firestore docs & permanent high-res links
  try {
    const uploaded = await uploadFileToFirebaseStorage(file, 'chats', storeSlug, {
      maxDim: 1280,
      quality: 0.85,
      compress: Boolean(file.type && file.type.startsWith('image/')),
    });
    return {
      url: uploaded.url,
      filename: file.name || (file.type?.startsWith('image/') ? 'image.webp' : 'attachment'),
      mimeType: uploaded.contentType,
      size: uploaded.size,
    };
  } catch {
    // Graceful fallback when Firebase Storage rules are not yet activated
  }

  if (file.type && file.type.startsWith('image/')) {
    const compressed = await readAndCompressImageFile(file, 165000, 1080);
    if (compressed && compressed.startsWith('data:image/') && compressed.length <= MAX_FIRESTORE_MEDIA_URL_CHARS) {
      return {
        url: compressed,
        filename: file.name || 'image.jpg',
        mimeType: 'image/jpeg',
        size: Math.round((compressed.length * 3) / 4),
      };
    }
  }

  const dataUrl = await blobToDataUrl(file);
  const safeMime = (file.type || 'application/octet-stream').split(';')[0].trim().toLowerCase();
  const isAllowedFirestoreDataUrl =
    /^data:(image|audio|application|text)\/[a-zA-Z0-9.+\-]+;base64,/i.test(dataUrl);

  if (
    file.size <= MAX_DIRECT_DOC_BYTES &&
    isAllowedFirestoreDataUrl &&
    dataUrl.length <= MAX_FIRESTORE_MEDIA_URL_CHARS
  ) {
    return {
      url: dataUrl,
      filename: file.name || 'attachment',
      mimeType: safeMime,
      size: file.size,
    };
  }

  return uploadChatMediaToServer({
    dataUrl,
    filename: file.name,
    mimeType: safeMime,
    senderRole,
  });
}

interface VoiceRecorderButtonProps {
  disabled?: boolean;
  onRecorded: (voice: RecordedVoicePayload) => void;
  onError?: (msg: string) => void;
  compact?: boolean;
}

export const VoiceRecorderButton: React.FC<VoiceRecorderButtonProps> = ({
  disabled = false,
  onRecorded,
  onError,
  compact = true,
}) => {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startMsRef = useRef<number>(0);
  const cancelledRef = useRef<boolean>(false);

  const cleanup = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
    setRecording(false);
    setSeconds(0);
  };

  const startRecording = async () => {
    if (disabled || recording) return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      onError?.('Voice recording is not supported on this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg', 'audio/mp4'];
      const chosenType = preferredTypes.find(
        (t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)
      );
      const recorder = chosenType
        ? new MediaRecorder(stream, { mimeType: chosenType })
        : new MediaRecorder(stream);
      chunksRef.current = [];
      cancelledRef.current = false;
      startMsRef.current = Date.now();
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        const wasCancelled = cancelledRef.current;
        const durationSec = Math.max(1, Math.round((Date.now() - startMsRef.current) / 1000));
        const mimeType = (recorder.mimeType || chosenType || 'audio/webm').split(';')[0];
        const blob = new Blob(chunksRef.current, { type: mimeType });
        cleanup();
        if (wasCancelled || blob.size === 0) return;
        try {
          const dataUrl = await blobToDataUrl(blob);
          onRecorded({ blob, dataUrl, mimeType, durationSec });
        } catch {
          onError?.('Could not process voice recording.');
        }
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setSeconds(0);
      timerRef.current = window.setInterval(() => {
        setSeconds((prev) => {
          if (prev >= 59) {
            recorderRef.current?.stop();
            return 60;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      cleanup();
      onError?.('Microphone permission denied. Please allow microphone access.');
    }
  };

  const stopAndSend = () => {
    cancelledRef.current = false;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    } else {
      cleanup();
    }
  };

  const cancelRecording = () => {
    cancelledRef.current = true;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    } else {
      cleanup();
    }
  };

  if (recording) {
    return (
      <div className="inline-flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-full px-2 py-1 shrink-0">
        <span className="w-2 h-2 rounded-full bg-rose-600 animate-pulse" />
        <span className="text-[11px] font-bold text-rose-700 font-mono-num min-w-[28px]">
          {formatDurationSec(seconds)}
        </span>
        <button
          type="button"
          onClick={cancelRecording}
          title="Cancel recording"
          className="p-1 rounded-full hover:bg-rose-100 text-rose-600 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={stopAndSend}
          title="Stop & send voice note"
          className="p-1 rounded-full bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
        >
          <Square className="w-3 h-3 fill-current" />
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void startRecording()}
      disabled={disabled}
      title="Record voice message"
      className={`${
        compact ? 'w-9 h-9' : 'px-2.5 h-9 gap-1'
      } rounded-full border border-stone-300 bg-white hover:bg-stone-100 text-stone-700 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50`}
    >
      <Mic className="w-4 h-4" />
      {!compact && <span className="text-xs font-semibold">Voice</span>}
    </button>
  );
};

interface FileAttachButtonProps {
  disabled?: boolean;
  uploading?: boolean;
  onSelectFile: (file: File) => void;
}

export const FileAttachButton: React.FC<FileAttachButtonProps> = ({
  disabled = false,
  uploading = false,
  onSelectFile,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,audio/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onSelectFile(f);
          e.target.value = '';
        }}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={disabled || uploading}
        title="Attach image or file (images auto-saved; docs up to 5 MB)"
        className="w-9 h-9 rounded-full border border-stone-300 bg-white hover:bg-stone-100 text-stone-700 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
      >
        {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Paperclip className="w-4 h-4" />}
      </button>
    </>
  );
};

interface ChatMessageMediaProps {
  msg: Pick<
    StoreChatMessage,
    'audioUrl' | 'audioDuration' | 'attachmentUrl' | 'attachmentName' | 'attachmentType' | 'attachmentSize'
  >;
  isMine: boolean;
}

export const ChatMessageMedia: React.FC<ChatMessageMediaProps> = ({ msg, isMine }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  if (!msg.audioUrl && !msg.attachmentUrl) return null;
  const url = msg.attachmentUrl || '';
  const isDataUrl = url.startsWith('data:');
  const isImage =
    Boolean(msg.attachmentType?.startsWith('image/')) ||
    url.startsWith('data:image/') ||
    /\.(jpg|jpeg|png|webp|gif)$/i.test(url);
  return (
    <div className="space-y-1.5 mb-1">
      {msg.audioUrl && (
        <div className="min-w-[190px] max-w-[240px]">
          <audio controls preload="metadata" src={msg.audioUrl} className="w-full h-8" />
          {typeof msg.audioDuration === 'number' && msg.audioDuration > 0 && (
            <div className={`text-[10px] mt-0.5 ${isMine ? 'text-white/80' : 'text-stone-500'}`}>
              Voice note · {formatDurationSec(msg.audioDuration)}
            </div>
          )}
        </div>
      )}
      {url && isImage && (
        imgFailed ? (
          <div
            className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-[11px] ${
              isMine
                ? 'bg-white/15 border-white/25 text-white/90'
                : 'bg-stone-50 border-stone-200 text-stone-500'
            }`}
          >
            <ImageOff className="w-4 h-4 shrink-0" />
            <span className="truncate max-w-[160px]">
              {msg.attachmentName || 'Image'} (unavailable — please resend)
            </span>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            className="block cursor-pointer text-left"
            title="View image"
          >
            <img
              src={url}
              alt={msg.attachmentName || 'Attachment'}
              onError={() => setImgFailed(true)}
              className="max-w-[210px] max-h-[210px] rounded-sm object-contain bg-white border border-black/10"
            />
          </button>
        )
      )}
      {url && !isImage && (
        <a
          href={url}
          download={msg.attachmentName || 'attachment'}
          target={isDataUrl ? undefined : '_blank'}
          rel={isDataUrl ? undefined : 'noopener noreferrer'}
          className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-[11px] font-semibold ${
            isMine
              ? 'bg-white/15 border-white/25 text-white hover:bg-white/25'
              : 'bg-stone-50 border-stone-200 text-stone-800 hover:bg-stone-100'
          }`}
        >
          <FileText className="w-4 h-4 shrink-0" />
          <span className="truncate max-w-[140px]">{msg.attachmentName || 'Download file'}</span>
          {msg.attachmentSize ? (
            <span className="text-[10px] opacity-75 shrink-0">{formatBytesCompact(msg.attachmentSize)}</span>
          ) : null}
          <Download className="w-3.5 h-3.5 shrink-0 ml-auto" />
        </a>
      )}
      {lightboxOpen && url && isImage && !imgFailed && (
        <div
          data-idai-lightbox="true"
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-[120] bg-black/80 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-3xl max-h-[90vh] bg-white border border-stone-300 shadow-2xl p-2 flex flex-col items-center gap-2"
          >
            <div className="w-full flex items-center justify-between gap-3 px-1">
              <span className="text-xs font-semibold text-stone-800 truncate">
                {msg.attachmentName || 'Image'}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <a
                  href={url}
                  download={msg.attachmentName || 'image.jpg'}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-semibold"
                >
                  <Download className="w-3.5 h-3.5" /> Download
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxOpen(false)}
                  className="p-1 hover:bg-stone-100 text-stone-600 cursor-pointer"
                  aria-label="Close preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <img
              src={url}
              alt={msg.attachmentName || 'Attachment'}
              className="max-w-full max-h-[78vh] object-contain bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
};
