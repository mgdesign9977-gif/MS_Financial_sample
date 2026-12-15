import React, { useState } from 'react';
import {
  RefreshCw,
  Table2,
  BarChart3,
  ShieldCheck,
  Link2,
  ArrowRight,
  FileSpreadsheet,
} from 'lucide-react';

interface SignedOutConnectProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  notice: string | null;
  onOpenPublicSheet?: (url: string) => Promise<void>;
  onOpenAttachedSample?: () => Promise<void>;
}

export const SignedOutConnect: React.FC<SignedOutConnectProps> = ({
  onSignIn,
  isSigningIn,
  notice,
  onOpenPublicSheet,
  onOpenAttachedSample,
}) => {
  const [publicUrl, setPublicUrl] = useState('');
  const [publicError, setPublicError] = useState<string | null>(null);
  const [isLoadingPublic, setIsLoadingPublic] = useState(false);

  const handlePublicSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onOpenPublicSheet || !publicUrl.trim()) return;
    setPublicError(null);
    setIsLoadingPublic(true);
    try {
      await onOpenPublicSheet(publicUrl);
    } catch (err: any) {
      setPublicError(err?.message || 'Unable to load that Google Sheet link.');
    } finally {
      setIsLoadingPublic(false);
    }
  };

  const handleSampleClick = async () => {
    if (!onOpenAttachedSample) return;
    setPublicError(null);
    setIsLoadingPublic(true);
    try {
      await onOpenAttachedSample();
    } catch (err: any) {
      setPublicError(err?.message || 'Unable to load attached Financial_Sample.');
    } finally {
      setIsLoadingPublic(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      <header className="border-b border-slate-200 bg-white px-6 lg:px-10 h-16 flex items-center justify-between gap-8">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          SheetLens Studio
        </span>
        <span className="text-xs text-slate-500 hidden sm:inline whitespace-nowrap">
          Google Drive &amp; Google Sheets Analytics
        </span>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-7 space-y-6">
            <div className="space-y-3">
              <p className="text-xs font-semibold tracking-wide text-blue-700">
                Live Spreadsheet Business Intelligence
              </p>
              <h1
                className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-[1.15]"
                style={{ textWrap: 'balance' }}
              >
                Turn any Google Sheet into an instant Looker Studio dashboard
              </h1>
              <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                Connect your Google Drive account to paste a spreadsheet link or
                choose a sheet directly from Drive. Charts, scorecards, and
                cross-filters refresh automatically whenever your sheet changes.
              </p>
            </div>

            {notice && (
              <div
                role="alert"
                className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900"
              >
                {notice}
              </div>
            )}

            <div className="pt-1 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={onSignIn}
                disabled={isSigningIn}
                className="gsi-material-button"
              >
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon">
                    <svg
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                      style={{ display: 'block' }}
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                      <path fill="none" d="M0 0h48v48H0z" />
                    </svg>
                  </div>
                  <span>
                    {isSigningIn ? 'Connecting...' : 'Sign in with Google'}
                  </span>
                </div>
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-500">
              <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0" />
              <span>
                Read-only access to Google Sheets and Google Drive spreadsheets
              </span>
            </div>

            {(onOpenPublicSheet || onOpenAttachedSample) && (
              <div className="pt-5 border-t border-slate-200 space-y-3">
                <p className="text-xs font-semibold text-slate-700">
                  Or load a public Google Sheet link / attached CSV directly
                </p>
                {publicError && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                    {publicError}
                  </p>
                )}
                {onOpenPublicSheet && (
                  <form
                    onSubmit={handlePublicSubmit}
                    className="flex flex-col sm:flex-row gap-2"
                  >
                    <div className="relative flex-1">
                      <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={publicUrl}
                        onChange={(e) => setPublicUrl(e.target.value)}
                        placeholder="Paste public Google Sheet URL (Anyone with link)..."
                        className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={isLoadingPublic || !publicUrl.trim()}
                      className="h-9 px-3.5 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-medium rounded-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <span>{isLoadingPublic ? 'Loading...' : 'Load Link'}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </form>
                )}
                {onOpenAttachedSample && (
                  <button
                    type="button"
                    onClick={handleSampleClick}
                    disabled={isLoadingPublic}
                    className="h-9 px-3.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-lg inline-flex items-center gap-2"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Open Attached Financial_Sample CSV</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              What connecting unlocks
            </h2>
            <ul className="space-y-4">
              <li className="flex items-start gap-3">
                <Table2 className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    Direct Sheet Link &amp; Drive Browser
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    Paste any Google Sheets or Drive CSV link, pick a tab, or
                    select directly from your recent Drive files.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <RefreshCw className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    Instant Update Detection
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    Watches spreadsheet revisions and cell changes continuously,
                    updating KPIs and charts the moment edits are saved.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <BarChart3 className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    Multi-Page Interactive Filtering
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    Cross-filter across Overview, Margins, Country × Segment
                    matrices, and the live Data Explorer.
                  </p>
                </div>
              </li>
            </ul>
          </div>
        </div>
      </main>
    </div>
  );
};
