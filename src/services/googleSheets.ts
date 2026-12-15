import { parseCsvText } from '../utils/sheetParser';

export class WorkspaceApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'WorkspaceApiError';
    this.status = status;
  }
}

export interface DriveFileSummary {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  version?: string;
  webViewLink?: string;
  ownerName?: string;
}

export interface SheetTabInfo {
  sheetId: number;
  title: string;
  index: number;
  rowCount?: number;
  columnCount?: number;
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl?: string;
  sheets: SheetTabInfo[];
}

export interface ParsedLinkRef {
  fileId: string;
  gid?: number;
}

export function extractSpreadsheetOrFileId(input: string): ParsedLinkRef | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const gidMatch = trimmed.match(/[#&?]gid=(\d+)/i);
  const gid = gidMatch ? Number(gidMatch[1]) : undefined;

  // Match /spreadsheets/d/{id} or /file/d/{id}
  const pathMatch = trimmed.match(/\/(?:spreadsheets|file)\/d\/([a-zA-Z0-9_-]{10,})/);
  if (pathMatch) {
    return { fileId: pathMatch[1], gid };
  }

  // Match ?id={id} or &id={id}
  const queryMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (queryMatch) {
    return { fileId: queryMatch[1], gid };
  }

  // Raw ID (no slashes or spaces)
  if (/^[a-zA-Z0-9_-]{15,}$/.test(trimmed)) {
    return { fileId: trimmed, gid };
  }

  return null;
}

async function apiFetch(url: string, token: string): Promise<Response> {
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
    cache: 'no-store',
  });

  if (res.status === 401) {
    throw new WorkspaceApiError(
      'Your Google session expired. Please sign in again to continue live syncing.',
      401
    );
  }

  if (!res.ok) {
    let message = `Google API request failed (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error?.message) {
        message = errBody.error.message;
      }
    } catch {
      // ignore json parse failure
    }
    throw new WorkspaceApiError(message, res.status);
  }

  return res;
}

export async function listDriveSpreadsheets(
  token: string,
  searchQuery?: string
): Promise<DriveFileSummary[]> {
  const filters = [
    "(mimeType='application/vnd.google-apps.spreadsheet' or mimeType='text/csv' or mimeType='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')",
    'trashed=false',
  ];

  if (searchQuery && searchQuery.trim()) {
    const escaped = searchQuery.trim().replace(/'/g, "\\'");
    filters.push(`name contains '${escaped}'`);
  }

  const params = new URLSearchParams({
    q: filters.join(' and '),
    fields:
      'files(id,name,mimeType,modifiedTime,version,webViewLink,owners(displayName))',
    orderBy: 'modifiedTime desc',
    pageSize: '25',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const res = await apiFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    token
  );
  const data = await res.json();

  return (data.files || []).map((f: any) => ({
    id: f.id,
    name: f.name,
    mimeType: f.mimeType,
    modifiedTime: f.modifiedTime,
    version: f.version,
    webViewLink: f.webViewLink,
    ownerName: f.owners?.[0]?.displayName,
  }));
}

export async function getDriveFileMeta(
  token: string,
  fileId: string
): Promise<DriveFileSummary> {
  const params = new URLSearchParams({
    fields: 'id,name,mimeType,modifiedTime,version,webViewLink,owners(displayName)',
    supportsAllDrives: 'true',
  });

  const res = await apiFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?${params.toString()}`,
    token
  );
  const f = await res.json();
  return {
    id: f.id,
    name: f.name,
    mimeType: f.mimeType,
    modifiedTime: f.modifiedTime,
    version: f.version,
    webViewLink: f.webViewLink,
    ownerName: f.owners?.[0]?.displayName,
  };
}

export async function getSpreadsheetMetadata(
  token: string,
  spreadsheetId: string
): Promise<SpreadsheetMetadata> {
  const params = new URLSearchParams({
    fields:
      'spreadsheetId,properties.title,spreadsheetUrl,sheets(properties(sheetId,title,index,gridProperties(rowCount,columnCount)))',
  });

  const res = await apiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?${params.toString()}`,
    token
  );
  const data = await res.json();

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Untitled Spreadsheet',
    spreadsheetUrl: data.spreadsheetUrl,
    sheets: (data.sheets || []).map((s: any) => ({
      sheetId: s.properties?.sheetId ?? 0,
      title: s.properties?.title || 'Sheet1',
      index: s.properties?.index ?? 0,
      rowCount: s.properties?.gridProperties?.rowCount,
      columnCount: s.properties?.gridProperties?.columnCount,
    })),
  };
}

export async function getSheetValues(
  token: string,
  spreadsheetId: string,
  sheetTitle: string
): Promise<string[][]> {
  // Quote sheet title for A1 notation safety
  const safeTitle = `'${sheetTitle.replace(/'/g, "''")}'`;
  const params = new URLSearchParams({
    valueRenderOption: 'FORMATTED_VALUE',
    dateTimeRenderOption: 'FORMATTED_STRING',
  });

  const res = await apiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(safeTitle)}?${params.toString()}`,
    token
  );
  const data = await res.json();
  return Array.isArray(data.values) ? data.values : [];
}

export async function getDriveCsvRows(
  token: string,
  fileId: string
): Promise<string[][]> {
  const res = await apiFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
    token
  );
  const text = await res.text();
  return parseCsvText(text);
}

export async function fetchPublicGoogleSheetCsv(
  spreadsheetId: string,
  gid?: number
): Promise<string[][]> {
  const gidParam = gid !== undefined ? `&gid=${gid}` : '';
  const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
    spreadsheetId
  )}/gviz/tq?tqx=out:csv${gidParam}&_t=${Date.now()}`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(
      `Unable to read public Google Sheet (${res.status}). Make sure link sharing is set to "Anyone with the link" or sign in with Google.`
    );
  }
  const text = await res.text();
  if (text.trim().startsWith('<!DOCTYPE') || text.trim().startsWith('<html')) {
    throw new Error(
      'This Google Sheet is private. Please sign in with Google or set sharing to "Anyone with the link can view".'
    );
  }
  return parseCsvText(text);
}

export async function fetchAttachedSampleRows(): Promise<string[][]> {
  const base = import.meta.env.BASE_URL || './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const res = await fetch(`${normalizedBase}assets/aistudio/Financial_Sample_94b01f77`, {
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error('Unable to load the attached sample CSV file.');
  }
  const text = await res.text();
  return parseCsvText(text);
}
