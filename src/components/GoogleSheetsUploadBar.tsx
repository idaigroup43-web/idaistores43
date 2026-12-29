import React, { useState } from 'react';
import { ExternalLink, FileSpreadsheet, RefreshCw, Upload, X } from 'lucide-react';
import { todayStr } from '../data/store';
import {
  createAndPopulateGoogleSheet,
  listRecentGoogleSheets,
  overwriteExistingGoogleSheet,
  SheetSummary,
  SheetTableData,
} from '../services/googleWorkspaceService';
import {
  GoogleWorkspaceConnectButton,
  useGoogleWorkspaceAuth,
  WorkspaceConfirmModal,
} from './GoogleWorkspaceUI';

export const GoogleSheetsUploadBar: React.FC<{
  businessName: string;
  reportTitle: string;
  getTables: () => SheetTableData[];
  compact?: boolean;
}> = ({ businessName, reportTitle, getTables, compact = false }) => {
  const authSnap = useGoogleWorkspaceAuth();
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [sheetUrl, setSheetUrl] = useState('');

  // Existing sheet picker & overwrite confirm state
  const [pickerOpen, setPickerOpen] = useState(false);
  const [loadingSheets, setLoadingSheets] = useState(false);
  const [sheets, setSheets] = useState<SheetSummary[]>([]);
  const [confirmOverwrite, setConfirmOverwrite] = useState<{
    sheet: SheetSummary;
    table: SheetTableData;
  } | null>(null);

  const handleUploadNew = async () => {
    if (!authSnap.accessToken) return;
    setErrorMsg('');
    setSuccessMsg('');
    setSheetUrl('');

    const tables = getTables();
    if (tables.length === 0) {
      setErrorMsg('No report table data found on screen to upload.');
      return;
    }

    setBusy(true);
    try {
      const title = `${businessName} - ${reportTitle} (${todayStr()})`;
      const result = await createAndPopulateGoogleSheet(authSnap.accessToken, title, tables);
      setSheetUrl(result.spreadsheetUrl);
      const totalRows = tables.reduce((s, t) => s + t.rows.length, 0);
      setSuccessMsg(
        `Uploaded "${reportTitle}" (${totalRows} row${totalRows === 1 ? '' : 's'}) to Google Sheets.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google Sheets upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const openExistingPicker = async () => {
    if (!authSnap.accessToken) return;
    setErrorMsg('');
    setSuccessMsg('');
    setPickerOpen(true);
    setLoadingSheets(true);
    try {
      const list = await listRecentGoogleSheets(authSnap.accessToken);
      setSheets(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not load your Google Sheets list.');
      setPickerOpen(false);
    } finally {
      setLoadingSheets(false);
    }
  };

  const handleSelectExisting = (sheet: SheetSummary) => {
    const tables = getTables();
    if (tables.length === 0) {
      setPickerOpen(false);
      setErrorMsg('No report table data found on screen to upload.');
      return;
    }
    setPickerOpen(false);
    setConfirmOverwrite({ sheet, table: tables[0] });
  };

  const handleConfirmOverwrite = async () => {
    if (!confirmOverwrite || !authSnap.accessToken) return;
    setBusy(true);
    setErrorMsg('');
    setSuccessMsg('');
    setSheetUrl('');
    try {
      const res = await overwriteExistingGoogleSheet(
        authSnap.accessToken,
        confirmOverwrite.sheet.id,
        confirmOverwrite.table
      );
      setSheetUrl(res.spreadsheetUrl);
      setSuccessMsg(
        `Updated tab "${res.sheetTabName}" in "${confirmOverwrite.sheet.name}" (${confirmOverwrite.table.rows.length} rows).`
      );
      setConfirmOverwrite(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update existing Google Sheet.');
      setConfirmOverwrite(null);
    } finally {
      setBusy(false);
    }
  };

  if (compact) {
    return (
      <div className="inline-flex flex-wrap items-center gap-2">
        {!authSnap.connected ? (
          <GoogleWorkspaceConnectButton
            compact
            label="Connect Sheets"
            onError={(msg) => setErrorMsg(msg)}
          />
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleUploadNew()}
            className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{busy ? 'Uploading...' : 'Upload to Google Sheets'}</span>
          </button>
        )}
        {sheetUrl && (
          <a
            href={sheetUrl}
            target="_blank"
            rel="noreferrer"
            className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-700 inline-flex items-center gap-1 hover:underline"
          >
            Open Sheet <ExternalLink className="w-3 h-3" />
          </a>
        )}
        {errorMsg && (
          <span className="text-[11px] font-medium text-rose-600">{errorMsg}</span>
        )}
      </div>
    );
  }

  return (
    <div className="mb-3 space-y-2 no-print">
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-900 truncate">
              Export to Google Sheets · {reportTitle}
            </div>
            <div className="text-[11px] text-slate-500">
              Upload the active report (including current filters) to a new or existing Google Sheet.
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <GoogleWorkspaceConnectButton
            compact
            label="Connect Google Sheets"
            onError={(msg) => setErrorMsg(msg)}
          />
          {authSnap.connected && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleUploadNew()}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Upload className="w-3.5 h-3.5" />
                {busy ? 'Uploading...' : 'Upload New Sheet'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void openExistingPicker()}
                className="px-3 py-1.5 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Update Existing
              </button>
            </>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
            className="text-rose-700 hover:text-rose-900 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex flex-wrap items-center justify-between gap-2">
          <span>{successMsg}</span>
          <div className="flex items-center gap-3">
            {sheetUrl && (
              <a
                href={sheetUrl}
                target="_blank"
                rel="noreferrer"
                className="font-bold text-emerald-700 inline-flex items-center gap-1 hover:underline"
              >
                Open in Google Sheets <ExternalLink className="w-3 h-3" />
              </a>
            )}
            <button
              type="button"
              onClick={() => setSuccessMsg('')}
              className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {pickerOpen && (
        <div className="fixed inset-0 z-[70] bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Select Google Sheet to Update</h3>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 max-h-80 overflow-y-auto">
              {loadingSheets ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  Loading your Google Sheets...
                </div>
              ) : sheets.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  No Google Sheets found in your Drive. Use &ldquo;Upload New Sheet&rdquo; instead.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  {sheets.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleSelectExisting(s)}
                      className="w-full px-3.5 py-2.5 text-left hover:bg-emerald-50 transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-bold text-slate-800 truncate">{s.name}</div>
                      <div className="text-[11px] text-slate-500 font-mono-num">
                        {s.modifiedTime ? new Date(s.modifiedTime).toLocaleString() : ''}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <WorkspaceConfirmModal
        open={Boolean(confirmOverwrite)}
        title="Overwrite Existing Google Sheet"
        description={`This will clear the first worksheet tab of "${confirmOverwrite?.sheet.name}" and replace its contents with "${reportTitle}".`}
        details={
          confirmOverwrite
            ? [
                `Spreadsheet: ${confirmOverwrite.sheet.name}`,
                `Rows to write: ${confirmOverwrite.table.rows.length}`,
                `Columns: ${confirmOverwrite.table.headers.length}`,
              ]
            : undefined
        }
        confirmLabel="Overwrite Sheet"
        danger
        busy={busy}
        onConfirm={() => void handleConfirmOverwrite()}
        onCancel={() => !busy && setConfirmOverwrite(null)}
      />
    </div>
  );
};
