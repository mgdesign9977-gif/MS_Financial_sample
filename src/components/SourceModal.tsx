import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  Link2,
  FileSpreadsheet,
  Search,
  RefreshCw,
  ArrowRight,
  FolderOpen,
  AlertCircle,
} from 'lucide-react';
import {
  DriveFileSummary,
  listDriveSpreadsheets,
  extractSpreadsheetOrFileId,
  WorkspaceApiError,
} from '../services/googleSheets';

interface SourceModalProps {
  isOpen: boolean;
  onClose: () => void;
  token: string;
  onSelectLinkOrId: (fileId: string, gid?: number) => Promise<void>;
  onLoadAttachedSample: () => Promise<void>;
  onAuthExpired: () => void;
  activeSourceId?: string | null;
  canClose: boolean;
}

export const SourceModal: React.FC<SourceModalProps> = ({
  isOpen,
  onClose,
  token,
  onSelectLinkOrId,
  onLoadAttachedSample,
  onAuthExpired,
  activeSourceId,
  canClose,
}) => {
  const [linkInput, setLinkInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [driveFiles, setDriveFiles] = useState<DriveFileSummary[]>([]);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadFiles = useCallback(
    async (query?: string) => {
      if (!token) return;
      setIsLoadingFiles(true);
      setErrorMsg(null);
      try {
        const files = await listDriveSpreadsheets(token, query);
        setDriveFiles(files);
      } catch (err: any) {
        if (err instanceof WorkspaceApiError && err.status === 401) {
          onAuthExpired();
          return;
        }
        setErrorMsg(err?.message || 'Unable to list Google Drive spreadsheets.');
      } finally {
        setIsLoadingFiles(false);
      }
    },
    [token, onAuthExpired]
  );

  useEffect(() => {
    if (isOpen) {
      loadFiles();
    }
  }, [isOpen, loadFiles]);

  if (!isOpen) return null;

  const handleLinkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const parsed = extractSpreadsheetOrFileId(linkInput);
    if (!parsed) {
      setErrorMsg(
        'Please paste a valid Google Sheets URL, Google Drive file link, or Spreadsheet ID.'
      );
      return;
    }

    setIsConnecting(true);
    try {
      await onSelectLinkOrId(parsed.fileId, parsed.gid);
      setLinkInput('');
      onClose();
    } catch (err: any) {
      if (err instanceof WorkspaceApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setErrorMsg(
        err?.message ||
          'Could not access that spreadsheet. Verify the link and Drive sharing permissions.'
      );
    } finally {
      setIsConnecting(false);
    }
  };

  const handleSelectDriveFile = async (fileId: string) => {
    setErrorMsg(null);
    setIsConnecting(true);
    try {
      await onSelectLinkOrId(fileId);
      onClose();
    } catch (err: any) {
      if (err instanceof WorkspaceApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setErrorMsg(err?.message || 'Failed to open the selected spreadsheet.');
    } finally {
      setIsConnecting(false);
    }
  };

  const handleSampleLoad = async () => {
    setErrorMsg(null);
    setIsConnecting(true);
    try {
      await onLoadAttachedSample();
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load attached CSV file.');
    } finally {
      setIsConnecting(false);
    }
  };

  const formatModified = (iso: string) => {
    try {
      return new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="source-modal-title"
        className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2
              id="source-modal-title"
              className="font-display text-base font-semibold text-slate-900"
            >
              Connect Google Sheet Data Source
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Paste your Google Sheets link or pick a spreadsheet from Google Drive
            </p>
          </div>
          {canClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              aria-label="Close modal"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-6 space-y-6 overflow-y-auto">
          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Paste Link Form */}
          <form onSubmit={handleLinkSubmit} className="space-y-2.5">
            <label
              htmlFor="sheet-link-input"
              className="block text-xs font-semibold text-slate-700"
            >
              Google Sheets or Drive File URL
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="sheet-link-input"
                  type="text"
                  value={linkInput}
                  onChange={(e) => setLinkInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
              <button
                type="submit"
                disabled={isConnecting || !linkInput.trim()}
                className="h-10 px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                <span>{isConnecting ? 'Loading...' : 'Connect Link'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>

          {/* Drive Browser */}
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <FolderOpen className="w-4 h-4 text-slate-400" />
                <span>Your Google Drive Spreadsheets</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        loadFiles(searchQuery);
                      }
                    }}
                    placeholder="Search Drive..."
                    className="h-8 pl-8 pr-2.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-600 w-44"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => loadFiles(searchQuery)}
                  disabled={isLoadingFiles}
                  className="h-8 px-2.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isLoadingFiles ? 'animate-spin' : ''}`}
                  />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-60 overflow-y-auto">
              {isLoadingFiles ? (
                <div className="p-4 space-y-3">
                  {[1, 2, 3].map((n) => (
                    <div
                      key={n}
                      className="h-10 bg-slate-100 rounded animate-pulse"
                    />
                  ))}
                </div>
              ) : driveFiles.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  No Google Sheets or CSV files found matching your search in
                  Drive. Paste a direct sheet URL above to connect.
                </div>
              ) : (
                driveFiles.map((file) => {
                  const isActive = activeSourceId === file.id;
                  const isCsv = file.mimeType === 'text/csv';
                  return (
                    <button
                      key={file.id}
                      type="button"
                      disabled={isConnecting}
                      onClick={() => handleSelectDriveFile(file.id)}
                      className={`w-full px-4 py-3 text-left flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors ${
                        isActive ? 'bg-blue-50/60' : ''
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <FileSpreadsheet
                          className={`w-4 h-4 shrink-0 ${
                            isCsv ? 'text-amber-600' : 'text-emerald-600'
                          }`}
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {file.name}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {isCsv ? 'Drive CSV' : 'Google Sheet'} · Updated{' '}
                            {formatModified(file.modifiedTime)}
                            {file.ownerName ? ` · ${file.ownerName}` : ''}
                          </p>
                        </div>
                      </div>
                      <span className="text-xs font-medium text-blue-600 whitespace-nowrap shrink-0">
                        {isActive ? 'Connected' : 'Connect'}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Attached File Option */}
          <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-slate-800">
                Attached file: Financial_Sample
              </p>
              <p className="text-xs text-slate-500">
                Preview the report with your attached 700-row Financial Sample CSV
                before linking your live Drive sheet.
              </p>
            </div>
            <button
              type="button"
              disabled={isConnecting}
              onClick={handleSampleLoad}
              className="h-9 px-3.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Load Attached CSV
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
