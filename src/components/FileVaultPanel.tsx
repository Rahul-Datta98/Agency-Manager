import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  ExternalLink,
  FileText,
  FolderLock,
  Globe,
  Link2,
  Plus,
  Search,
  Upload,
  Users,
} from 'lucide-react';
import type {
  Client,
  EmployeeProfile,
  VaultAccessScope,
  VaultCategory,
  VaultFile,
} from '../types/erp';
import {
  BLUEPRINT_LIMITS,
  VAULT_ACCESS_SCOPES,
  VAULT_CATEGORIES,
} from '../types/erp';
import { generateSafeId, isSafeHttpUrl, normalizeEmail, sanitizeText } from '../utils/erpCalculations';
import {
  filterVisibleVaultFiles,
  formatVaultFileSize,
  normalizeVaultExternalUrl,
  validateVaultInlineFile,
} from '../utils/vaultFiles';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import { Modal } from './Modal';

interface FileVaultPanelProps {
  ownerId: string;
  agencyName: string;
  currentUserName: string;
  viewerEmail: string | null;
  isAdminViewer: boolean;
  canUpload: boolean;
  files: VaultFile[];
  clients: Client[];
  employeeProfiles?: EmployeeProfile[];
  onCreateFile: (file: VaultFile) => Promise<void>;
  onDeleteFile: (id: string) => Promise<void>;
  onNotify?: (msg: string) => void;
}

const SCOPE_BADGE: Record<VaultAccessScope, { label: string; badgeClass: string }> = {
  team: {
    label: 'Team Internal',
    badgeClass: 'bg-[#EDE9FE] text-[#6D28D9] border-[#14121E]',
  },
  owner_admin: {
    label: 'Owner / Private KYC',
    badgeClass: 'bg-[#FFE4E6] text-[#9F1239] border-[#14121E]',
  },
  client_shared: {
    label: 'Client Portal Shared',
    badgeClass: 'bg-[#CCFBF1] text-[#0F766E] border-[#14121E]',
  },
};

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read file contents.'));
      }
    };
    reader.onerror = () => reject(new Error('File read interrupted.'));
    reader.readAsDataURL(file);
  });
}

export function FileVaultPanel({
  ownerId,
  agencyName,
  currentUserName,
  viewerEmail,
  isAdminViewer,
  canUpload,
  files,
  clients,
  employeeProfiles = [],
  onCreateFile,
  onDeleteFile,
  onNotify,
}: FileVaultPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | VaultCategory>('ALL');
  const [scopeFilter, setScopeFilter] = useState<'ALL' | VaultAccessScope>('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<VaultCategory>('Client Contract');
  const [storageType, setStorageType] = useState<'url' | 'inline'>('url');
  const [externalUrl, setExternalUrl] = useState('');
  const [inlineFileName, setInlineFileName] = useState('');
  const [inlineMimeType, setInlineMimeType] = useState('');
  const [inlineSizeBytes, setInlineSizeBytes] = useState(0);
  const [inlineDataUrl, setInlineDataUrl] = useState('');
  const [accessScope, setAccessScope] = useState<VaultAccessScope>('team');
  const [clientId, setClientId] = useState('');
  const [employeeEmail, setEmployeeEmail] = useState('');
  const [notes, setNotes] = useState('');

  const availableCategories = useMemo(
    () => (isAdminViewer ? VAULT_CATEGORIES : VAULT_CATEGORIES.filter((c) => c !== 'Employee KYC')),
    [isAdminViewer],
  );

  const availableScopes = useMemo(
    () =>
      isAdminViewer
        ? VAULT_ACCESS_SCOPES
        : VAULT_ACCESS_SCOPES.filter((s) => s.value !== 'owner_admin'),
    [isAdminViewer],
  );

  const visibleFiles = useMemo(() => {
    const rbacFiltered = filterVisibleVaultFiles({
      files,
      isAdminViewer,
      isInternalStaff: true,
      userEmail: viewerEmail ?? '',
    });

    const q = search.trim().toLowerCase();
    return rbacFiltered.filter((f) => {
      if (categoryFilter !== 'ALL' && f.category !== categoryFilter) return false;
      if (scopeFilter !== 'ALL' && f.accessScope !== scopeFilter) return false;
      if (!q) return true;
      return (
        f.title.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q) ||
        f.clientName.toLowerCase().includes(q) ||
        f.fileName.toLowerCase().includes(q) ||
        f.notes.toLowerCase().includes(q) ||
        f.uploadedBy.toLowerCase().includes(q)
      );
    });
  }, [files, isAdminViewer, viewerEmail, search, categoryFilter, scopeFilter]);

  const counts = useMemo(() => {
    const base = filterVisibleVaultFiles({
      files,
      isAdminViewer,
      isInternalStaff: true,
      userEmail: viewerEmail ?? '',
    });
    return {
      total: base.length,
      clientShared: base.filter((f) => f.accessScope === 'client_shared').length,
      inlineFiles: base.filter((f) => f.storageType === 'inline').length,
      privateOwner: base.filter((f) => f.accessScope === 'owner_admin').length,
    };
  }, [files, isAdminViewer, viewerEmail]);

  const resetForm = () => {
    setFormError(null);
    setTitle('');
    setCategory('Client Contract');
    setStorageType('url');
    setExternalUrl('');
    setInlineFileName('');
    setInlineMimeType('');
    setInlineSizeBytes(0);
    setInlineDataUrl('');
    setAccessScope('team');
    setClientId('');
    setEmployeeEmail('');
    setNotes('');
  };

  const handleOpenAddModal = () => {
    resetForm();
    setModalOpen(true);
  };

  const handlePickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setFormError(null);
    if (!file) return;

    const validation = validateVaultInlineFile({
      name: file.name,
      type: file.type,
      size: file.size,
    });
    if (!validation.ok) {
      setFormError(validation.error);
      return;
    }

    try {
      const dataUrl = await readFileAsDataUrl(file);
      if (dataUrl.length > BLUEPRINT_LIMITS.vaultFileDataUrlMaxChars) {
        setFormError(
          'Encoded file exceeds Firestore document safety cap. Attach a Google Drive / Dropbox link instead.',
        );
        return;
      }
      setStorageType('inline');
      setInlineFileName(file.name.slice(0, 180));
      setInlineMimeType(validation.mimeType.slice(0, 120));
      setInlineSizeBytes(file.size);
      setInlineDataUrl(dataUrl);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^.]+$/, '').slice(0, 160));
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to read selected file.');
    }
  };

  const handleSaveVaultFile = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanTitle = sanitizeText(title, 160);
    if (!cleanTitle) {
      setFormError('Enter a clear document or deliverable title.');
      return;
    }

    const effectiveScope: VaultAccessScope = isAdminViewer
      ? accessScope
      : accessScope === 'owner_admin'
        ? 'team'
        : accessScope;
    const effectiveCategory: VaultCategory = isAdminViewer
      ? category
      : category === 'Employee KYC'
        ? 'General'
        : category;

    let cleanExternalUrl = '';
    let cleanFileName = '';
    let cleanMimeType = '';
    let cleanSizeBytes = 0;
    let cleanDataUrl = '';

    if (storageType === 'url') {
      const normalized = normalizeVaultExternalUrl(externalUrl);
      if (!normalized) {
        setFormError('Enter a valid https:// or http:// cloud link (Google Drive, Figma, Dropbox, Canva, Notion).');
        return;
      }
      cleanExternalUrl = normalized;
    } else {
      if (!inlineDataUrl || !inlineFileName) {
        setFormError('Select a file up to 600 KB to store directly in Cloud Vault.');
        return;
      }
      cleanFileName = sanitizeText(inlineFileName, 180);
      cleanMimeType = sanitizeText(inlineMimeType, 120) || 'application/octet-stream';
      cleanSizeBytes = Math.min(BLUEPRINT_LIMITS.vaultFileMaxBytes, Math.max(0, inlineSizeBytes));
      cleanDataUrl = inlineDataUrl;
    }

    const matchedClient = clientId ? clients.find((c) => c.id === clientId) : undefined;
    const cleanEmployeeEmail = normalizeEmail(employeeEmail).slice(0, 160);
    const matchedEmp = cleanEmployeeEmail
      ? employeeProfiles.find((ep) => normalizeEmail(ep.email) === cleanEmployeeEmail)
      : undefined;

    const record: VaultFile = {
      id: generateSafeId('flt'),
      ownerId,
      title: cleanTitle,
      category: effectiveCategory,
      storageType,
      externalUrl: cleanExternalUrl,
      fileName: cleanFileName,
      mimeType: cleanMimeType,
      sizeBytes: cleanSizeBytes,
      fileDataUrl: cleanDataUrl,
      accessScope: effectiveScope,
      clientId: matchedClient?.id ?? '',
      clientName: matchedClient ? sanitizeText(matchedClient.name, 120) : '',
      employeeId: matchedEmp?.id ?? '',
      employeeEmail: cleanEmployeeEmail,
      uploadedBy: sanitizeText(currentUserName || viewerEmail || 'Team Member', 120) || 'Team Member',
      uploadedAt: new Date().toISOString().slice(0, 10),
      notes: sanitizeText(notes, 600),
    };

    setSaving(true);
    try {
      await onCreateFile(record);
      setModalOpen(false);
      resetForm();
      onNotify?.(`Added "${record.title}" to ${agencyName} Cloud File Vault.`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="studio-card-sm p-3.5 bg-[#FFFDF8]">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#5B586B]">
            Vault Records
          </div>
          <div className="font-display text-2xl font-extrabold text-[#14121E] mt-0.5 tabular-nums">
            {counts.total}
          </div>
          <div className="text-[11px] text-[#5B586B]">Role-scoped live sync</div>
        </div>
        <div className="studio-card-sm p-3.5 bg-[#CCFBF1]">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0F766E]">
            Client Portal Shared
          </div>
          <div className="font-display text-2xl font-extrabold text-[#14121E] mt-0.5 tabular-nums">
            {counts.clientShared}
          </div>
          <div className="text-[11px] font-bold text-[#0F766E]">Visible in Client Portal</div>
        </div>
        <div className="studio-card-sm p-3.5 bg-[#EDE9FE]">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#6D28D9]">
            Stored Directly
          </div>
          <div className="font-display text-2xl font-extrabold text-[#14121E] mt-0.5 tabular-nums">
            {counts.inlineFiles}
          </div>
          <div className="text-[11px] font-bold text-[#6D28D9]">Offline-ready ≤600 KB docs</div>
        </div>
        <div className="studio-card-sm p-3.5 bg-[#D7FF40]">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#14121E]">
            Private KYC / Owner
          </div>
          <div className="font-display text-2xl font-extrabold text-[#14121E] mt-0.5 tabular-nums">
            {counts.privateOwner}
          </div>
          <div className="text-[11px] font-bold text-[#14121E]/80">Protected RBAC Vault</div>
        </div>
      </div>

      {/* Filter & Upload Toolbar */}
      <div className="studio-card-sm p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-[#5B586B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search contracts, brand guides, links..."
              aria-label="Search Cloud File Vault"
              className="studio-input w-full !pl-9 !py-2 text-xs"
            />
          </div>

          <select
            aria-label="Filter by vault category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | VaultCategory)}
            className="studio-input !w-auto !py-2 text-xs font-bold"
          >
            <option value="ALL">All Categories</option>
            {availableCategories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by access scope"
            value={scopeFilter}
            onChange={(e) => setScopeFilter(e.target.value as 'ALL' | VaultAccessScope)}
            className="studio-input !w-auto !py-2 text-xs font-bold"
          >
            <option value="ALL">All Access Scopes</option>
            {availableScopes.map((sc) => (
              <option key={sc.value} value={sc.value}>
                {sc.label}
              </option>
            ))}
          </select>
        </div>

        {canUpload && (
          <button
            type="button"
            onClick={handleOpenAddModal}
            className="studio-btn-primary px-4 py-2 text-xs shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add File or Cloud Link
          </button>
        )}
      </div>

      {/* Vault File Cards */}
      {visibleFiles.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visibleFiles.map((file) => {
            const scopeInfo = SCOPE_BADGE[file.accessScope] ?? SCOPE_BADGE.team;
            const isSafeUrl = file.storageType === 'url' && isSafeHttpUrl(file.externalUrl);
            const isInlineReady = file.storageType === 'inline' && Boolean(file.fileDataUrl);
            const canDeleteThis =
              isAdminViewer ||
              (canUpload && file.accessScope !== 'owner_admin' && file.category !== 'Employee KYC');

            return (
              <article
                key={file.id}
                className="studio-card-sm p-4 flex flex-col justify-between gap-3 bg-white"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-extrabold uppercase ${scopeInfo.badgeClass}`}
                    >
                      {file.accessScope === 'owner_admin' ? (
                        <FolderLock className="w-3 h-3" />
                      ) : file.accessScope === 'client_shared' ? (
                        <Globe className="w-3 h-3" />
                      ) : (
                        <Users className="w-3 h-3" />
                      )}
                      {scopeInfo.label}
                    </span>

                    <span className="rounded-md border border-[#14121E]/25 bg-[#F5F2EB] px-2 py-0.5 text-[10px] font-bold text-[#14121E]">
                      {file.category}
                    </span>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <div className="h-9 w-9 rounded-xl border-2 border-[#14121E] bg-[#FFFDF8] flex items-center justify-center shrink-0">
                      {file.storageType === 'url' ? (
                        <Link2 className="w-4 h-4 text-[#6D28D9]" />
                      ) : (
                        <FileText className="w-4 h-4 text-[#0F766E]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display text-sm font-extrabold text-[#14121E] leading-snug break-words">
                        {file.title}
                      </h3>
                      <div className="text-[11px] font-mono text-[#5B586B] truncate mt-0.5">
                        {file.storageType === 'inline'
                          ? `${file.fileName} (${formatVaultFileSize(file.sizeBytes)})`
                          : 'Cloud Link · External Drive'}
                      </div>
                    </div>
                  </div>

                  {(file.clientName || file.employeeEmail) && (
                    <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                      {file.clientName && (
                        <span className="rounded border border-[#14121E]/25 bg-[#F5F2EB] px-2 py-0.5 text-[#14121E]">
                          Client: {file.clientName}
                        </span>
                      )}
                      {file.employeeEmail && (
                        <span className="rounded border border-[#14121E]/25 bg-[#FEF3C7] px-2 py-0.5 text-[#92400E]">
                          Staff: {file.employeeEmail}
                        </span>
                      )}
                    </div>
                  )}

                  {file.notes && (
                    <p className="text-xs text-[#5B586B] leading-relaxed break-words">
                      {file.notes}
                    </p>
                  )}
                </div>

                <div className="pt-2.5 border-t-2 border-dashed border-[#14121E]/15 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[10px] font-bold text-[#5B586B]">
                    {file.uploadedBy} · {file.uploadedAt}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {isSafeUrl && (
                      <a
                        href={file.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-2.5 py-1 text-[11px] font-extrabold text-[#14121E] hover:brightness-95"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Open Link
                      </a>
                    )}
                    {isInlineReady && (
                      <a
                        href={file.fileDataUrl}
                        download={file.fileName || `${file.title}.pdf`}
                        className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#CCFBF1] px-2.5 py-1 text-[11px] font-extrabold text-[#0F766E] hover:brightness-95"
                      >
                        <Download className="w-3 h-3" />
                        Download
                      </a>
                    )}
                    {canDeleteThis && (
                      <ConfirmDeleteButton
                        ariaLabel={`Delete vault file ${file.title}`}
                        onConfirm={() => onDeleteFile(file.id)}
                        size="xs"
                      />
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="studio-card-sm p-10 text-center space-y-2 bg-[#FAF8F2]">
          <FolderLock className="w-8 h-8 text-[#6D28D9] mx-auto" />
          <div className="font-display text-base font-extrabold text-[#14121E]">
            {files.length === 0 ? 'Cloud File Vault is ready' : 'No matching vault files'}
          </div>
          <p className="text-xs text-[#5B586B] max-w-md mx-auto">
            Store client agreements, creative deliverables, brand guidelines, receipts, and Google Drive links with strict Role-Based access control.
          </p>
        </div>
      )}

      {/* Upload / Attach Modal */}
      <Modal
        open={modalOpen}
        title="Add File or Cloud Link to Vault"
        subtitle="Attach any Google Drive / Dropbox / Figma URL or upload a compact document up to 600 KB directly to Firebase."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSaveVaultFile} className="space-y-4">
          {formError && (
            <div
              role="alert"
              className="rounded-xl border-2 border-[#E11D48] bg-[#FFE4E6] p-3 text-xs font-bold text-[#9F1239] flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="vault-title" className="block text-xs font-bold text-[#14121E] mb-1">
                Document Title *
              </label>
              <input
                id="vault-title"
                type="text"
                required
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Q1 Brand Guidelines or Retainer MSA"
                className="studio-input text-sm"
              />
            </div>

            <div>
              <label htmlFor="vault-category" className="block text-xs font-bold text-[#14121E] mb-1">
                Category
              </label>
              <select
                id="vault-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as VaultCategory)}
                className="studio-input text-xs font-bold"
              >
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="vault-scope" className="block text-xs font-bold text-[#14121E] mb-1">
                Who Can View This? (RBAC)
              </label>
              <select
                id="vault-scope"
                value={accessScope}
                onChange={(e) => setAccessScope(e.target.value as VaultAccessScope)}
                className="studio-input text-xs font-bold"
              >
                {availableScopes.map((sc) => (
                  <option key={sc.value} value={sc.value}>
                    {sc.label} — {sc.hint}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Storage Mode Switcher */}
          <div className="rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] p-3 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setStorageType('url')}
                className={`inline-flex items-center gap-1.5 rounded-lg border-2 border-[#14121E] px-3 py-1.5 text-xs font-extrabold transition ${
                  storageType === 'url'
                    ? 'bg-[#14121E] text-[#D7FF40]'
                    : 'bg-white text-[#14121E]'
                }`}
              >
                <Link2 className="w-3.5 h-3.5" />
                Cloud Link (Drive / Figma / Dropbox)
              </button>
              <button
                type="button"
                onClick={() => setStorageType('inline')}
                className={`inline-flex items-center gap-1.5 rounded-lg border-2 border-[#14121E] px-3 py-1.5 text-xs font-extrabold transition ${
                  storageType === 'inline'
                    ? 'bg-[#14121E] text-[#D7FF40]'
                    : 'bg-white text-[#14121E]'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                Upload File (≤600 KB)
              </button>
            </div>

            {storageType === 'url' ? (
              <div>
                <label htmlFor="vault-url" className="block text-xs font-bold text-[#14121E] mb-1">
                  HTTPS Document URL *
                </label>
                <input
                  id="vault-url"
                  type="url"
                  value={externalUrl}
                  onChange={(e) => setExternalUrl(e.target.value)}
                  placeholder="https://drive.google.com/file/d/..."
                  className="studio-input text-xs font-mono"
                />
              </div>
            ) : (
              <div className="space-y-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip"
                  onChange={(e) => void handlePickFile(e)}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-dashed border-[#14121E]/40 bg-white p-3">
                  <div className="min-w-0 text-xs">
                    {inlineFileName ? (
                      <div className="font-bold text-[#0F766E] truncate">
                        {inlineFileName} ({formatVaultFileSize(inlineSizeBytes)})
                      </div>
                    ) : (
                      <div className="text-[#5B586B]">
                        PDF, PNG/JPG, Office doc, CSV, or ZIP up to 600 KB
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="studio-btn-outline px-3 py-1.5 text-xs shrink-0"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Choose File
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="vault-client" className="block text-xs font-bold text-[#14121E] mb-1">
                Tag Client Account (Optional)
              </label>
              <select
                id="vault-client"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                className="studio-input text-xs font-bold"
              >
                <option value="">General / Agency-wide</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {isAdminViewer && (
              <div>
                <label htmlFor="vault-emp-email" className="block text-xs font-bold text-[#14121E] mb-1">
                  Tag Employee Email (for Private Self KYC)
                </label>
                <input
                  id="vault-emp-email"
                  type="email"
                  list="vault-emp-emails"
                  value={employeeEmail}
                  onChange={(e) => setEmployeeEmail(e.target.value)}
                  placeholder="employee@agency.com"
                  className="studio-input text-xs"
                />
                {employeeProfiles.length > 0 && (
                  <datalist id="vault-emp-emails">
                    {employeeProfiles.map((ep) => (
                      <option key={ep.id} value={ep.email}>
                        {ep.fullName}
                      </option>
                    ))}
                  </datalist>
                )}
              </div>
            )}

            <div className="sm:col-span-2">
              <label htmlFor="vault-notes" className="block text-xs font-bold text-[#14121E] mb-1">
                Notes (Optional)
              </label>
              <textarea
                id="vault-notes"
                rows={2}
                maxLength={600}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Context, renewal date, or access notes..."
                className="studio-input text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="studio-btn-outline px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="studio-btn-primary px-5 py-2 text-xs disabled:opacity-60"
            >
              {saving ? 'Saving to Vault...' : 'Save to Cloud Vault'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
