import React, { useCallback, useEffect, useState } from 'react';
import {
  Cloud,
  Download,
  ExternalLink,
  HardDrive,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { AppDatabase } from '../types';
import { todayStr } from '../data/store';
import {
  deleteDriveBackup,
  downloadDriveBackup,
  DRIVE_BACKUP_FOLDER_NAME,
  DriveBackupFile,
  listDriveBackups,
  uploadJsonBackupToDrive,
} from '../services/googleWorkspaceService';
import {
  GoogleWorkspaceConnectButton,
  useGoogleWorkspaceAuth,
  WorkspaceConfirmModal,
} from './GoogleWorkspaceUI';

function formatBytes(raw?: string): string {
  const n = Number(raw || 0);
  if (!Number.isFinite(n) || n <= 0) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString();
}

export const GoogleDriveBackupCard: React.FC<{
  db: AppDatabase;
  businessName: string;
  onRestoreDatabase: (next: AppDatabase) => void;
  onLocalDownload?: (fileName: string) => void;
  onNotice?: (msg: string) => void;
}> = ({ db, businessName, onRestoreDatabase, onLocalDownload, onNotice }) => {
  const authSnap = useGoogleWorkspaceAuth();
  const [folderId, setFolderId] = useState<string>('');
  const [files, setFiles] = useState<DriveBackupFile[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [alsoDownloadLocal, setAlsoDownloadLocal] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [lastUploadedUrl, setLastUploadedUrl] = useState('');

  const [confirmState, setConfirmState] = useState<{
    kind: 'restore' | 'overwrite' | 'delete';
    file: DriveBackupFile;
  } | null>(null);

  const bizSlug =
    businessName.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'IDAI_Business';

  const loadFiles = useCallback(async (token: string, existingFolderId?: string) => {
    setLoadingList(true);
    setErrorMsg('');
    try {
      const res = await listDriveBackups(token, existingFolderId || undefined);
      setFolderId(res.folderId);
      setFiles(res.files);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load Google Drive backups.');
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    if (authSnap.connected && authSnap.accessToken) {
      void loadFiles(authSnap.accessToken);
    } else {
      setFiles([]);
      setFolderId('');
      setLastUploadedUrl('');
    }
  }, [authSnap.connected, authSnap.accessToken, loadFiles]);

  const handleSaveNewBackup = async () => {
    if (!authSnap.accessToken) return;
    const fileName = `IDAI_Backup_${bizSlug}_${todayStr()}_${new Date().toISOString().slice(11, 16).replace(':', '')}.json`;
    setUploading(true);
    setErrorMsg('');
    setSuccessMsg('');
    setLastUploadedUrl('');
    try {
      const uploaded = await uploadJsonBackupToDrive(authSnap.accessToken, fileName, db, {
        folderId: folderId || undefined,
      });
      if (alsoDownloadLocal && onLocalDownload) {
        onLocalDownload(fileName);
      }
      setLastUploadedUrl(uploaded.webViewLink || '');
      const msg = alsoDownloadLocal
        ? `Saved "${uploaded.name}" to Google Drive and local computer.`
        : `Saved "${uploaded.name}" to Google Drive.`;
      setSuccessMsg(msg);
      onNotice?.(msg);
      await loadFiles(authSnap.accessToken, folderId || undefined);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google Drive upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmState || !authSnap.accessToken) return;
    const { kind, file } = confirmState;
    setActionBusy(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      if (kind === 'overwrite') {
        const updated = await uploadJsonBackupToDrive(authSnap.accessToken, file.name, db, {
          overwriteFileId: file.id,
        });
        setLastUploadedUrl(updated.webViewLink || file.webViewLink || '');
        const msg = `Updated Google Drive backup "${file.name}".`;
        setSuccessMsg(msg);
        onNotice?.(msg);
        await loadFiles(authSnap.accessToken, folderId || undefined);
      } else if (kind === 'restore') {
        const parsed = await downloadDriveBackup<AppDatabase>(authSnap.accessToken, file.id);
        if (!parsed || !parsed.businesses || !parsed.auth) {
          throw new Error('Selected Drive file is not a valid IDAI backup format.');
        }
        onRestoreDatabase(parsed);
        const msg = `Restored backup "${file.name}" from Google Drive.`;
        setSuccessMsg(msg);
        onNotice?.(msg);
      } else if (kind === 'delete') {
        await deleteDriveBackup(authSnap.accessToken, file.id);
        const msg = `Deleted "${file.name}" from Google Drive.`;
        setSuccessMsg(msg);
        onNotice?.(msg);
        await loadFiles(authSnap.accessToken, folderId || undefined);
      }
      setConfirmState(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google Drive action failed.');
      setConfirmState(null);
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-200 text-sky-600 flex items-center justify-center shrink-0">
            <Cloud className="w-4.5 h-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Google Drive Cloud Backup</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Save complete business backups (.json) directly to your Google Drive folder{' '}
              <span className="font-semibold text-slate-700">{DRIVE_BACKUP_FOLDER_NAME}</span> alongside local downloads.
            </p>
          </div>
        </div>
        <GoogleWorkspaceConnectButton
          label="Connect Google Drive"
          onError={(msg) => setErrorMsg(msg)}
        />
      </div>

      {errorMsg && (
        <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          {authSnap.connected && authSnap.accessToken && (
            <button
              type="button"
              onClick={() => void loadFiles(authSnap.accessToken!, folderId || undefined)}
              className="text-rose-800 font-bold underline shrink-0 cursor-pointer"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {successMsg && (
        <div className="px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex flex-wrap items-center justify-between gap-2">
          <span>{successMsg}</span>
          {lastUploadedUrl && (
            <a
              href={lastUploadedUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline"
            >
              Open in Drive <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      )}

      {authSnap.connected && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={uploading}
                onClick={() => void handleSaveNewBackup()}
                className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Upload className="w-3.5 h-3.5" />
                {uploading ? 'Saving to Drive...' : 'Save Backup to Google Drive'}
              </button>
              {onLocalDownload && (
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={alsoDownloadLocal}
                    onChange={(e) => setAlsoDownloadLocal(e.target.checked)}
                    className="rounded border-slate-300 text-sky-600"
                  />
                  <HardDrive className="w-3.5 h-3.5 text-slate-400" />
                  <span>Also save local .json copy</span>
                </label>
              )}
            </div>

            <button
              type="button"
              disabled={loadingList}
              onClick={() =>
                authSnap.accessToken && void loadFiles(authSnap.accessToken, folderId || undefined)
              }
              className="px-3 py-1.5 border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
              Refresh List
            </button>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px] font-bold text-slate-600 uppercase tracking-wide">
              <span>Saved Drive Backups</span>
              <span className="font-mono-num">{files.length} file(s)</span>
            </div>

            {loadingList ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Loading backups from Google Drive...
              </div>
            ) : files.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No backups found in Google Drive yet. Click &ldquo;Save Backup to Google Drive&rdquo; to create your first backup.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                {files.map((f) => (
                  <div
                    key={f.id}
                    className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-800 truncate">{f.name}</div>
                      <div className="text-[11px] text-slate-500 font-mono-num">
                        {formatDateTime(f.modifiedTime)} · {formatBytes(f.size)}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setConfirmState({ kind: 'restore', file: f })}
                        className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" /> Restore
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmState({ kind: 'overwrite', file: f })}
                        className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Upload className="w-3 h-3" /> Replace
                      </button>
                      {f.webViewLink && (
                        <a
                          href={f.webViewLink}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1.5 border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 rounded-md"
                          title="Open in Google Drive"
                        >
                          <Download className="w-3 h-3" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setConfirmState({ kind: 'delete', file: f })}
                        className="p-1.5 border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 rounded-md cursor-pointer"
                        title="Delete from Google Drive"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      <WorkspaceConfirmModal
        open={Boolean(confirmState)}
        title={
          confirmState?.kind === 'delete'
            ? 'Delete Google Drive Backup'
            : confirmState?.kind === 'overwrite'
              ? 'Replace Existing Drive Backup'
              : 'Restore Backup from Google Drive'
        }
        description={
          confirmState?.kind === 'delete'
            ? `Are you sure you want to permanently delete "${confirmState.file.name}" from Google Drive?`
            : confirmState?.kind === 'overwrite'
              ? `This will overwrite "${confirmState.file.name}" in Google Drive with your current software data.`
              : `This will replace your current software data with "${confirmState?.file.name}" from Google Drive.`
        }
        details={
          confirmState
            ? [
                `File: ${confirmState.file.name}`,
                `Modified: ${formatDateTime(confirmState.file.modifiedTime)}`,
                `Size: ${formatBytes(confirmState.file.size)}`,
              ]
            : undefined
        }
        confirmLabel={
          confirmState?.kind === 'delete'
            ? 'Delete File'
            : confirmState?.kind === 'overwrite'
              ? 'Replace Backup'
              : 'Restore Now'
        }
        danger={confirmState?.kind === 'delete' || confirmState?.kind === 'restore'}
        busy={actionBusy}
        onConfirm={() => void handleConfirmAction()}
        onCancel={() => !actionBusy && setConfirmState(null)}
      />
    </div>
  );
};
