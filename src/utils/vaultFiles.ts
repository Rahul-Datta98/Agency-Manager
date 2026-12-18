import type { VaultCategory, VaultFile } from '../types/erp';
import { BLUEPRINT_LIMITS, VAULT_CATEGORIES } from '../types/erp';

const ALLOWED_EXTENSIONS = new Set([
  'pdf',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'txt',
  'csv',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'zip',
]);

const ALLOWED_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'text/plain',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip',
  'application/x-zip-compressed',
]);

export function validateVaultInlineFile(file: {
  name: string;
  type: string;
  size: number;
}): { ok: true; mimeType: string } | { ok: false; error: string } {
  if (!file || !file.name) {
    return { ok: false, error: 'Please choose a file first.' };
  }
  if (file.size <= 0) {
    return { ok: false, error: 'Selected file is empty.' };
  }
  if (file.size > BLUEPRINT_LIMITS.vaultFileMaxBytes) {
    return {
      ok: false,
      error: `File exceeds the ${Math.round(BLUEPRINT_LIMITS.vaultFileMaxBytes / 1024)} KB inline Cloud Vault limit. Use a Google Drive / Dropbox Cloud Link for larger files.`,
    };
  }

  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const mime = (file.type || '').toLowerCase().trim();
  if (!ALLOWED_EXTENSIONS.has(ext) && (!mime || !ALLOWED_MIMES.has(mime))) {
    return {
      ok: false,
      error: 'Unsupported file format. Allowed: PDF, PNG/JPG/WEBP, Office docs, CSV, TXT, or ZIP.',
    };
  }

  return {
    ok: true,
    mimeType: mime || (ext === 'pdf' ? 'application/pdf' : 'application/octet-stream'),
  };
}

export function normalizeVaultExternalUrl(rawUrl: string): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.length > 400) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString().slice(0, 400);
  } catch {
    return null;
  }
}

export function filterVisibleVaultFiles(params: {
  files: VaultFile[];
  isAdminViewer: boolean;
  isInternalStaff: boolean;
  userEmail: string;
  assignedClientIds?: string[];
}): VaultFile[] {
  const userEmailLower = (params.userEmail || '').trim().toLowerCase();
  const clientSet = new Set(params.assignedClientIds || []);

  return params.files.filter((file) => {
    if (params.isAdminViewer) return true;

    if (params.isInternalStaff) {
      if (file.accessScope === 'owner_admin' || file.category === 'Employee KYC') {
        const taggedEmail = (file.employeeEmail || '').trim().toLowerCase();
        return Boolean(userEmailLower && taggedEmail && taggedEmail === userEmailLower);
      }
      return file.accessScope === 'team' || file.accessScope === 'client_shared';
    }

    // External Client Viewer: only client_shared docs matching assigned clientId (or general shared)
    if (file.accessScope !== 'client_shared') return false;
    if (!file.clientId) return true;
    return clientSet.has(file.clientId);
  });
}

export function formatVaultFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'Cloud Link';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round((bytes / 1024) * 10) / 10} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function isValidVaultCategory(value: string): value is VaultCategory {
  return (VAULT_CATEGORIES as readonly string[]).includes(value);
}
