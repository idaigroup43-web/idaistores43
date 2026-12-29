const COUNTRY_CODES: Record<string, string> = {
  pakistan: '92',
  oman: '968',
  uae: '971',
  'united arab emirates': '971',
  'saudi arabia': '966',
  ksa: '966',
  qatar: '974',
  kuwait: '965',
  bahrain: '973',
  india: '91',
  bangladesh: '880',
  uk: '44',
  'united kingdom': '44',
  usa: '1',
  'united states': '1',
  canada: '1',
  malaysia: '60',
  indonesia: '62',
  turkey: '90',
};

export function normalizePhoneForWhatsApp(rawPhone: string, country?: string): string {
  let digits = (rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  const code = COUNTRY_CODES[(country || 'Pakistan').trim().toLowerCase()] || '92';
  if (digits.startsWith('0')) {
    digits = code + digits.slice(1);
  } else if (code === '92' && digits.length === 10 && digits.startsWith('3')) {
    digits = '92' + digits;
  } else if (code === '968' && digits.length === 8) {
    digits = '968' + digits;
  }
  return digits;
}

export function buildWhatsAppChatUrl(
  rawPhone: string,
  text: string,
  country?: string,
  preferWeb = false
): string {
  const digits = normalizePhoneForWhatsApp(rawPhone, country);
  const encodedText = encodeURIComponent(text);
  if (preferWeb) {
    return digits
      ? `https://web.whatsapp.com/send?phone=${digits}&text=${encodedText}`
      : `https://web.whatsapp.com/send?text=${encodedText}`;
  }
  return digits
    ? `https://wa.me/${digits}?text=${encodedText}`
    : `https://wa.me/?text=${encodedText}`;
}

export interface WaBackendStatus {
  bizId: string;
  status: 'disconnected' | 'connecting' | 'qr' | 'connected';
  qr: string | null;
  phone: string | null;
  name: string | null;
  connectedAt: string | null;
  lastError: string | null;
}

export async function fetchWaStatus(bizId: string): Promise<WaBackendStatus | null> {
  try {
    const res = await fetch(`/api/whatsapp/status?bizId=${encodeURIComponent(bizId)}`);
    if (!res.ok) return null;
    return (await res.json()) as WaBackendStatus;
  } catch {
    return null;
  }
}

export async function requestWaConnect(
  bizId: string,
  reset = false
): Promise<WaBackendStatus | null> {
  try {
    const res = await fetch('/api/whatsapp/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bizId, reset }),
    });
    if (!res.ok) return null;
    return (await res.json()) as WaBackendStatus;
  } catch {
    return null;
  }
}

export async function requestWaDisconnect(bizId: string): Promise<WaBackendStatus | null> {
  try {
    const res = await fetch('/api/whatsapp/disconnect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bizId }),
    });
    if (!res.ok) return null;
    return (await res.json()) as WaBackendStatus;
  } catch {
    return null;
  }
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to encode PDF'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read PDF blob'));
    reader.readAsDataURL(blob);
  });
}

export async function sendWaPdfViaBackend(params: {
  bizId: string;
  phone: string;
  country?: string;
  filename: string;
  blob: Blob;
  caption: string;
}): Promise<{ ok: boolean; error?: string; normalizedPhone?: string }> {
  try {
    const pdfBase64 = await blobToBase64(params.blob);
    const res = await fetch('/api/whatsapp/send-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bizId: params.bizId,
        phone: params.phone,
        country: params.country || 'Pakistan',
        filename: params.filename,
        pdfBase64,
        caption: params.caption,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || 'Could not send PDF on WhatsApp.' };
    }
    return { ok: true, normalizedPhone: data.normalizedPhone };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'WhatsApp server unreachable.',
    };
  }
}

export async function sendWaTextViaBackend(params: {
  bizId: string;
  phone: string;
  country?: string;
  text: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/whatsapp/send-text', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bizId: params.bizId,
        phone: params.phone,
        country: params.country || 'Pakistan',
        text: params.text,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || 'Could not send WhatsApp message.' };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'WhatsApp server unreachable.',
    };
  }
}
