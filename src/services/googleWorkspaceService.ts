import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup } from 'firebase/auth';
import { auth } from '../firebase';
import { PartyRecord } from '../types';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.activity',
  'https://www.googleapis.com/auth/drive.activity.readonly',
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.apps.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.install',
  'https://www.googleapis.com/auth/drive.meet.readonly',
  'https://www.googleapis.com/auth/drive.metadata',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/drive.photos.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.scripts',
  'https://www.googleapis.com/auth/contacts',
  'https://www.googleapis.com/auth/contacts.other.readonly',
  'https://www.googleapis.com/auth/contacts.readonly',
  'https://www.googleapis.com/auth/directory.readonly',
  'https://www.googleapis.com/auth/user.addresses.read',
  'https://www.googleapis.com/auth/user.birthday.read',
  'https://www.googleapis.com/auth/user.emails.read',
  'https://www.googleapis.com/auth/user.gender.read',
  'https://www.googleapis.com/auth/user.organization.read',
  'https://www.googleapis.com/auth/user.phonenumbers.read',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
] as const;

export const DRIVE_BACKUP_FOLDER_NAME = 'IDAI STORES 43 Backups';

export class WorkspaceAuthError extends Error {
  constructor(message = 'Google session expired. Please reconnect your Google account.') {
    super(message);
    this.name = 'WorkspaceAuthError';
  }
}

export interface WorkspaceAuthSnapshot {
  connected: boolean;
  email: string;
  displayName: string;
  accessToken: string | null;
}

export interface DriveBackupFile {
  id: string;
  name: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
}

export interface SheetTableData {
  title: string;
  headers: string[];
  rows: (string | number)[][];
}

export interface ExistingContactKeys {
  phones: Set<string>;
  emails: Set<string>;
  names: Set<string>;
}

export interface BulkContactSyncResult {
  created: number;
  skipped: number;
  failed: { name: string; error: string }[];
}

export interface SheetSummary {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

// In-memory ONLY cache — never persisted to localStorage or sessionStorage.
let cachedAccessToken: string | null = null;
let cachedEmail = '';
let cachedDisplayName = '';

type AuthListener = (snap: WorkspaceAuthSnapshot) => void;
const listeners = new Set<AuthListener>();

function emitAuthChange() {
  const snap = getWorkspaceAuthSnapshot();
  listeners.forEach((fn) => fn(snap));
}

onAuthStateChanged(auth, (user) => {
  if (!user) {
    cachedAccessToken = null;
    cachedEmail = '';
    cachedDisplayName = '';
    emitAuthChange();
  }
});

export function getWorkspaceAuthSnapshot(): WorkspaceAuthSnapshot {
  return {
    connected: Boolean(cachedAccessToken),
    email: cachedEmail,
    displayName: cachedDisplayName,
    accessToken: cachedAccessToken,
  };
}

export function subscribeWorkspaceAuth(listener: AuthListener): () => void {
  listeners.add(listener);
  listener(getWorkspaceAuthSnapshot());
  return () => {
    listeners.delete(listener);
  };
}

export function getWorkspaceAccessToken(): string | null {
  return cachedAccessToken;
}

export function hasWorkspaceToken(): boolean {
  return Boolean(cachedAccessToken);
}

export function clearWorkspaceToken(): void {
  cachedAccessToken = null;
  cachedEmail = '';
  cachedDisplayName = '';
  emitAuthChange();
}

export async function connectGoogleWorkspace(): Promise<WorkspaceAuthSnapshot> {
  const provider = new GoogleAuthProvider();
  for (const scope of WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({ prompt: 'select_account' });

  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken || null;
  if (!accessToken) {
    throw new Error('Could not obtain Google access token. Please allow permissions and try again.');
  }

  cachedAccessToken = accessToken;
  cachedEmail = result.user.email || '';
  cachedDisplayName = result.user.displayName || result.user.email || 'Google Account';
  emitAuthChange();
  return getWorkspaceAuthSnapshot();
}

async function workspaceFetch(
  url: string,
  token: string,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);

  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    clearWorkspaceToken();
    throw new WorkspaceAuthError(
      'Google authorization expired or was revoked. Please click "Connect Google" again.'
    );
  }
  if (!res.ok) {
    let message = `Google API error (${res.status})`;
    try {
      const data = (await res.json()) as { error?: { message?: string } };
      if (data?.error?.message) message = data.error.message;
    } catch {
      // ignore json parse failure
    }
    throw new Error(message);
  }
  return res;
}

/* =========================================================
   GOOGLE DRIVE HELPERS (JSON Backup, List, Restore, Delete)
   ========================================================= */

export async function findOrCreateDriveFolder(
  token: string,
  folderName = DRIVE_BACKUP_FOLDER_NAME
): Promise<string> {
  const escaped = folderName.replace(/'/g, "\\'");
  const q = encodeURIComponent(
    `name = '${escaped}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const searchRes = await workspaceFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=10`,
    token
  );
  const searchJson = (await searchRes.json()) as { files?: { id: string; name: string }[] };
  if (searchJson.files && searchJson.files.length > 0) {
    return searchJson.files[0].id;
  }

  const createRes = await workspaceFetch('https://www.googleapis.com/drive/v3/files', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function listDriveBackups(
  token: string,
  folderId?: string
): Promise<{ folderId: string; files: DriveBackupFile[] }> {
  const targetFolderId = folderId || (await findOrCreateDriveFolder(token));
  const q = encodeURIComponent(
    `'${targetFolderId}' in parents and mimeType = 'application/json' and trashed = false`
  );
  const res = await workspaceFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime%20desc&fields=files(id,name,modifiedTime,size,webViewLink)&pageSize=50`,
    token
  );
  const data = (await res.json()) as { files?: DriveBackupFile[] };
  return { folderId: targetFolderId, files: data.files || [] };
}

export async function uploadJsonBackupToDrive(
  token: string,
  fileName: string,
  payload: unknown,
  opts?: { folderId?: string; overwriteFileId?: string }
): Promise<DriveBackupFile> {
  const cleanName = fileName.trim().endsWith('.json')
    ? fileName.trim()
    : `${fileName.trim() || 'IDAI_Backup'}.json`;

  const boundary = `idai_boundary_${Date.now()}`;
  const metadata: Record<string, unknown> = {
    name: cleanName,
    mimeType: 'application/json',
  };

  if (!opts?.overwriteFileId) {
    const folderId = opts?.folderId || (await findOrCreateDriveFolder(token));
    metadata.parents = [folderId];
  }

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(payload, null, 2)}\r\n` +
    `--${boundary}--`;

  const url = opts?.overwriteFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(opts.overwriteFileId)}?uploadType=multipart&fields=id,name,modifiedTime,size,webViewLink`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,size,webViewLink`;

  const res = await workspaceFetch(url, token, {
    method: opts?.overwriteFileId ? 'PATCH' : 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
  return (await res.json()) as DriveBackupFile;
}

export async function downloadDriveBackup<T = unknown>(
  token: string,
  fileId: string
): Promise<T> {
  const res = await workspaceFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    token
  );
  return (await res.json()) as T;
}

export async function deleteDriveBackup(token: string, fileId: string): Promise<void> {
  await workspaceFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    token,
    { method: 'DELETE' }
  );
}

/* =========================================================
   GOOGLE CONTACTS (PEOPLE API) HELPERS
   ========================================================= */

function normalizePhoneKey(raw?: string): string {
  return (raw || '').replace(/\D+/g, '').slice(-10);
}

function normalizeEmailKey(raw?: string): string {
  return (raw || '').trim().toLowerCase();
}

function normalizeNameKey(raw?: string): string {
  return (raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

interface PeopleConnection {
  names?: { displayName?: string }[];
  phoneNumbers?: { value?: string }[];
  emailAddresses?: { value?: string }[];
}

export async function listExistingGoogleContactKeys(token: string): Promise<ExistingContactKeys> {
  const phones = new Set<string>();
  const emails = new Set<string>();
  const names = new Set<string>();
  let pageToken = '';

  for (let i = 0; i < 10; i++) {
    const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const res = await workspaceFetch(
      `https://people.googleapis.com/v1/people/me/connections?personFields=names,phoneNumbers,emailAddresses&pageSize=500${tokenParam}`,
      token
    );
    const data = (await res.json()) as {
      connections?: PeopleConnection[];
      nextPageToken?: string;
    };
    for (const c of data.connections || []) {
      for (const p of c.phoneNumbers || []) {
        const key = normalizePhoneKey(p.value);
        if (key.length >= 6) phones.add(key);
      }
      for (const e of c.emailAddresses || []) {
        const key = normalizeEmailKey(e.value);
        if (key) emails.add(key);
      }
      for (const n of c.names || []) {
        const key = normalizeNameKey(n.displayName);
        if (key) names.add(key);
      }
    }
    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }

  return { phones, emails, names };
}

function isPartyDuplicate(party: PartyRecord, keys: ExistingContactKeys): boolean {
  const phoneKey = normalizePhoneKey(party.phone);
  if (phoneKey.length >= 6 && keys.phones.has(phoneKey)) return true;
  const emailKey = normalizeEmailKey(party.email);
  if (emailKey && keys.emails.has(emailKey)) return true;
  const nameKey = normalizeNameKey(party.name);
  if (!phoneKey && !emailKey && nameKey && keys.names.has(nameKey)) return true;
  return false;
}

export async function savePartyToGoogleContacts(
  token: string,
  party: PartyRecord,
  businessName?: string
): Promise<{ resourceName?: string }> {
  const exactName = party.name.trim().replace(/\s+/g, ' ');
  const body: Record<string, unknown> = {
    names: [{ givenName: exactName }],
  };

  if (party.phone?.trim()) {
    const cleanPhone = party.phone.trim().replace(/[^\d+]/g, '');
    body.phoneNumbers = [{ value: cleanPhone || party.phone.trim(), type: 'mobile' }];
  }
  if (party.email?.trim()) {
    body.emailAddresses = [{ value: party.email.trim(), type: 'work' }];
  }
  const addressLine = party.billingAddress?.trim() || party.shippingAddress?.trim() || '';
  if (addressLine || party.state || party.country) {
    body.addresses = [
      {
        streetAddress: addressLine || undefined,
        region: party.state || undefined,
        country: party.country || undefined,
        type: 'work',
      },
    ];
  }
  body.organizations = [
    {
      name: party.firmName || businessName || 'IDAI STORES 43',
      title:
        party.type === 'supplier'
          ? 'Supplier'
          : party.type === 'both'
            ? 'Customer & Supplier'
            : 'Customer',
    },
  ];
  const notesLines = [
    `Party Type: ${party.type}`,
    party.contactPerson ? `Contact Person: ${party.contactPerson}` : '',
    party.gstNumber ? `Tax/GST: ${party.gstNumber}` : '',
    party.notes ? `Notes: ${party.notes}` : '',
  ].filter(Boolean);
  if (notesLines.length > 0) {
    body.biographies = [{ value: notesLines.join('\n'), contentType: 'TEXT_PLAIN' }];
  }

  const res = await workspaceFetch('https://people.googleapis.com/v1/people:createContact', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return (await res.json()) as { resourceName?: string };
}

export async function bulkSavePartiesToGoogleContacts(
  token: string,
  parties: PartyRecord[],
  opts: { businessName?: string; skipDuplicates?: boolean },
  onProgress?: (done: number, total: number, currentName: string) => void
): Promise<BulkContactSyncResult> {
  const keys = opts.skipDuplicates
    ? await listExistingGoogleContactKeys(token)
    : { phones: new Set<string>(), emails: new Set<string>(), names: new Set<string>() };

  let created = 0;
  let skipped = 0;
  const failed: { name: string; error: string }[] = [];

  for (let i = 0; i < parties.length; i++) {
    const p = parties[i];
    onProgress?.(i, parties.length, p.name);
    if (!p.name.trim()) {
      skipped++;
      continue;
    }
    if (opts.skipDuplicates && isPartyDuplicate(p, keys)) {
      skipped++;
      continue;
    }
    try {
      await savePartyToGoogleContacts(token, p, opts.businessName);
      created++;
      const phoneKey = normalizePhoneKey(p.phone);
      if (phoneKey.length >= 6) keys.phones.add(phoneKey);
      const emailKey = normalizeEmailKey(p.email);
      if (emailKey) keys.emails.add(emailKey);
      keys.names.add(normalizeNameKey(p.name));
    } catch (err) {
      if (err instanceof WorkspaceAuthError) throw err;
      failed.push({
        name: p.name,
        error: err instanceof Error ? err.message : 'Failed to create contact',
      });
    }
  }
  onProgress?.(parties.length, parties.length, '');
  return { created, skipped, failed };
}

/* =========================================================
   GOOGLE SHEETS API HELPERS
   ========================================================= */

function sanitizeSheetTitle(raw: string, fallback: string, used: Set<string>): string {
  const base = (raw || fallback)
    .replace(/[\\/?*[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || fallback;
  let title = base;
  let n = 2;
  while (used.has(title.toLowerCase())) {
    title = `${base.slice(0, 72)} (${n++})`;
  }
  used.add(title.toLowerCase());
  return title;
}

function escapeSheetRangeName(title: string): string {
  return `'${title.replace(/'/g, "''")}'`;
}

export async function listRecentGoogleSheets(token: string): Promise<SheetSummary[]> {
  const q = encodeURIComponent(
    "mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false"
  );
  const res = await workspaceFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime%20desc&fields=files(id,name,modifiedTime,webViewLink)&pageSize=25`,
    token
  );
  const data = (await res.json()) as { files?: SheetSummary[] };
  return data.files || [];
}

export async function createAndPopulateGoogleSheet(
  token: string,
  spreadsheetTitle: string,
  tables: SheetTableData[]
): Promise<{ spreadsheetId: string; spreadsheetUrl: string; title: string }> {
  const safeTables = tables.filter((t) => t.headers.length > 0 || t.rows.length > 0);
  if (safeTables.length === 0) {
    throw new Error('No tabular report data found to upload.');
  }

  const usedTitles = new Set<string>();
  const normalized = safeTables.map((t, idx) => ({
    ...t,
    title: sanitizeSheetTitle(t.title, `Report ${idx + 1}`, usedTitles),
  }));

  const createRes = await workspaceFetch('https://sheets.googleapis.com/v4/spreadsheets', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      properties: { title: spreadsheetTitle.trim() || 'IDAI Report' },
      sheets: normalized.map((t) => ({
        properties: {
          title: t.title,
          gridProperties: { frozenRowCount: t.headers.length > 0 ? 1 : 0 },
        },
      })),
    }),
  });

  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl: string;
    sheets?: { properties?: { sheetId?: number; title?: string } }[];
  };

  const valueData = normalized.map((t) => {
    const values = [...(t.headers.length > 0 ? [t.headers] : []), ...t.rows];
    return {
      range: `${escapeSheetRangeName(t.title)}!A1`,
      values,
    };
  });

  await workspaceFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(created.spreadsheetId)}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: valueData,
      }),
    }
  );

  // Format header rows bold with subtle tint
  const formatRequests = (created.sheets || [])
    .map((s) => s.properties?.sheetId)
    .filter((id): id is number => typeof id === 'number')
    .map((sheetId) => ({
      repeatCell: {
        range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 0.93, green: 0.95, blue: 1 },
            textFormat: { bold: true },
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat.bold)',
      },
    }));

  if (formatRequests.length > 0) {
    try {
      await workspaceFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(created.spreadsheetId)}:batchUpdate`,
        token,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ requests: formatRequests }),
        }
      );
    } catch {
      // Non-fatal formatting failure; data is already written.
    }
  }

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    title: spreadsheetTitle,
  };
}

export async function overwriteExistingGoogleSheet(
  token: string,
  spreadsheetId: string,
  table: SheetTableData
): Promise<{ spreadsheetId: string; spreadsheetUrl: string; sheetTabName: string }> {
  // Fetch spreadsheet metadata first so we never hardcode "Sheet1"
  const metaRes = await workspaceFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetUrl,sheets.properties(sheetId,title)`,
    token
  );
  const meta = (await metaRes.json()) as {
    spreadsheetUrl?: string;
    sheets?: { properties?: { sheetId?: number; title?: string } }[];
  };
  const firstTabTitle = meta.sheets?.[0]?.properties?.title;
  if (!firstTabTitle) {
    throw new Error('Could not find any worksheet tab inside the selected Google Sheet.');
  }
  const safeRange = escapeSheetRangeName(firstTabTitle);

  await workspaceFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(safeRange)}:clear`,
    token,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }
  );

  const values = [...(table.headers.length > 0 ? [table.headers] : []), ...table.rows];
  await workspaceFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`${safeRange}!A1`)}?valueInputOption=USER_ENTERED`,
    token,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ values }),
    }
  );

  return {
    spreadsheetId,
    spreadsheetUrl:
      meta.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    sheetTabName: firstTabTitle,
  };
}

function readCleanCellText(cell: Element): string {
  const clone = cell.cloneNode(true) as HTMLElement;
  clone
    .querySelectorAll('[data-auto-col-funnel="1"], [data-col-filter-trigger="1"], button.no-print, svg')
    .forEach((n) => n.remove());
  return (clone.textContent || '').replace(/\s+/g, ' ').trim();
}

export function extractTablesFromElement(
  container: HTMLElement | null,
  defaultTitle = 'Report'
): SheetTableData[] {
  if (!container) return [];
  const tableEls = Array.from(container.querySelectorAll('table'));
  const results: SheetTableData[] = [];

  tableEls.forEach((tbl, idx) => {
    const htmlTbl = tbl as HTMLElement;
    if (htmlTbl.offsetParent === null) return;

    const headerCells = Array.from(tbl.querySelectorAll('thead tr th, thead tr td'));
    const headers = headerCells.map(readCleanCellText);

    const bodyRows = Array.from(tbl.querySelectorAll('tbody tr'));
    const rows: (string | number)[][] = [];
    for (const tr of bodyRows) {
      const style = window.getComputedStyle(tr);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const cells = Array.from(tr.querySelectorAll('td, th')).map(readCleanCellText);
      if (cells.length === 0) continue;
      // Skip empty placeholder rows with a single "No ..." message spanning all cols
      if (cells.length === 1 && headerCells.length > 1) continue;
      rows.push(cells);
    }

    const footRows = Array.from(tbl.querySelectorAll('tfoot tr'));
    for (const tr of footRows) {
      const cells = Array.from(tr.querySelectorAll('td, th')).map(readCleanCellText);
      if (cells.some(Boolean)) rows.push(cells);
    }

    if (headers.length > 0 || rows.length > 0) {
      results.push({
        title: tableEls.length === 1 ? defaultTitle : `${defaultTitle} ${idx + 1}`,
        headers,
        rows,
      });
    }
  });

  return results;
}
