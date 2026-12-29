import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  MessageCircle,
  QrCode,
  RefreshCw,
  Smartphone,
  Unlink,
} from 'lucide-react';
import QRCode from 'qrcode';
import {
  fetchWaStatus,
  requestWaConnect,
  requestWaDisconnect,
  WaBackendStatus,
} from '../utils/whatsapp';

interface WhatsAppLinkCardProps {
  bizId: string;
}

export const WhatsAppLinkCard: React.FC<WhatsAppLinkCardProps> = ({ bizId }) => {
  const [status, setStatus] = useState<WaBackendStatus | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const poll = async () => {
      const st = await fetchWaStatus(bizId);
      if (!active || !st) return;
      setStatus(st);
      if (st.lastError) setError(st.lastError);
    };
    poll();
    const shouldPoll = status?.status === 'connecting' || status?.status === 'qr';
    if (!shouldPoll) {
      return () => {
        active = false;
      };
    }
    const timer = setInterval(poll, 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [bizId, status?.status]);

  useEffect(() => {
    let active = true;
    if (!status?.qr) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(status.qr, {
      width: 280,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [status?.qr]);

  const handleConnect = async (reset = false) => {
    setBusy(true);
    setError('');
    try {
      const st = await requestWaConnect(bizId, reset);
      if (!st) {
        setError('WhatsApp linking server is unreachable.');
        return;
      }
      setStatus(st);
      if (st.lastError) setError(st.lastError);
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    setError('');
    try {
      const st = await requestWaDisconnect(bizId);
      setStatus(st);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold text-slate-900">
          <Smartphone className="w-4 h-4 text-emerald-600" />
          <span>WhatsApp Linked Device Connection (Direct PDF Send)</span>
        </div>
        {status?.status === 'connected' ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[11px]">
            <CheckCircle2 className="w-3.5 h-3.5" /> Connected
          </span>
        ) : status?.status === 'qr' ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[11px]">
            <QrCode className="w-3.5 h-3.5" /> Scan QR from Phone
          </span>
        ) : (
          <span className="text-[11px] font-semibold text-slate-500">Disconnected</span>
        )}
      </div>

      {error && (
        <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-medium">
          {error}
        </div>
      )}

      {status?.status === 'connected' ? (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-lg border border-emerald-200">
          <div className="flex items-center gap-2.5">
            <MessageCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            <div>
              <div className="font-bold text-slate-900">
                {status.name || 'Linked WhatsApp Mobile'}
              </div>
              <div className="text-[11px] text-slate-500 font-mono-num">
                {status.phone || 'Verified'}{' '}
                {status.connectedAt ? `· Connected ${status.connectedAt}` : ''}
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handleDisconnect}
            className="px-3 py-1.5 border border-rose-200 text-rose-600 hover:bg-rose-50 rounded-lg font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Unlink className="w-3.5 h-3.5" /> Disconnect
          </button>
        </div>
      ) : status?.qr && qrDataUrl ? (
        <div className="flex flex-col sm:flex-row items-center gap-4 bg-white p-3.5 rounded-lg border border-slate-200">
          <div className="flex flex-col items-center shrink-0">
            <img
              src={qrDataUrl}
              alt="WhatsApp Linked Devices QR"
              className="w-36 h-36 border border-slate-200 rounded-lg object-contain"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => handleConnect(true)}
              className="mt-1.5 text-[11px] font-semibold text-emerald-700 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${busy ? 'animate-spin' : ''}`} />
              Refresh QR
            </button>
          </div>
          <div className="space-y-1.5 text-slate-600">
            <div className="font-bold text-slate-900">Link Your WhatsApp:</div>
            <p>
              Open WhatsApp &rarr; <strong>Linked Devices &rarr; Link a Device</strong> and scan
              this QR code. Once linked, all Sale Invoices can send real PDF attachments directly.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-lg border border-slate-200">
          <p className="text-slate-600 flex-1 min-w-[200px]">
            Connect your business WhatsApp account once via QR code to send PDF bills directly from
            any invoice.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleConnect(false)}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {busy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <QrCode className="w-3.5 h-3.5" />
            )}
            <span>{busy ? 'Generating QR...' : 'Connect WhatsApp QR'}</span>
          </button>
        </div>
      )}
    </div>
  );
};
