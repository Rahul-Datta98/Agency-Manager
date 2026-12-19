import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  GitMerge,
  Mail,
  Plus,
  Route,
  Sparkles,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { Modal } from './Modal';
import type {
  LeadContact,
  LeaveRequest,
  TeamMember,
} from '../types/erp';
import {
  buildMergedLeadRecord,
  encodeUtmTagNote,
  enrichLeadFromDomainOrEmail,
  findLeadDuplicateClusters,
  parseInboundEmailToLead,
  suggestLeadAssignee,
  type AssignmentRule,
} from '../utils/crmEnterpriseSuite';

interface DuplicateMergeModalProps {
  open: boolean;
  onClose: () => void;
  leads: LeadContact[];
  onMerge: (mergedPrimary: LeadContact, secondaryToArchive: LeadContact) => Promise<void>;
}

const MERGE_FIELDS: {
  key: 'businessName' | 'contactPerson' | 'phone' | 'email' | 'area' | 'category' | 'website' | 'estimatedValue';
  label: string;
}[] = [
  { key: 'businessName', label: 'Business Name' },
  { key: 'contactPerson', label: 'Contact Person' },
  { key: 'phone', label: 'Phone' },
  { key: 'email', label: 'Email' },
  { key: 'area', label: 'Area / City' },
  { key: 'category', label: 'Industry / Category' },
  { key: 'website', label: 'Website' },
  { key: 'estimatedValue', label: 'Est. Value' },
];

export function DuplicateMergeModal({ open, onClose, leads, onMerge }: DuplicateMergeModalProps) {
  const clusters = useMemo(() => findLeadDuplicateClusters(leads), [leads]);
  const [clusterIdx, setClusterIdx] = useState(0);
  const [choices, setChoices] = useState<Partial<Record<(typeof MERGE_FIELDS)[number]['key'], 'primary' | 'secondary'>>>({});
  const [busy, setBusy] = useState(false);

  const activeCluster = clusters[Math.min(clusterIdx, Math.max(0, clusters.length - 1))];
  const primary = activeCluster?.leads[0];
  const secondary = activeCluster?.leads[1];

  const handleConfirmMerge = async () => {
    if (!primary || !secondary) return;
    setBusy(true);
    try {
      const merged = buildMergedLeadRecord(primary, secondary, choices);
      const archivedSecondary: LeadContact = {
        ...secondary,
        status: 'not_interested',
        notes: `[MERGED_INTO: ${primary.businessName}] ${secondary.notes || ''}`.trim().slice(0, 990),
      };
      await onMerge(merged, archivedSecondary);
      setChoices({});
      setClusterIdx(0);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Smart Deduplication & Side-by-Side Merge"
      subtitle="Zero data loss: all notes from both records are combined into the kept lead, and the duplicate is safely marked merged."
      maxWidthClass="max-w-3xl"
    >
      {clusters.length === 0 ? (
        <div className="rounded-xl bg-[#CCFBF1] border border-[#0F766E]/30 p-6 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 text-[#0F766E] mx-auto" />
          <div className="font-display text-sm font-extrabold text-[#0F766E]">
            Your Lead Sheet is clean — zero duplicate clusters found.
          </div>
          <p className="text-xs text-[#0F766E]">
            Matching checks phone (last 10 digits), email address, and normalized business name.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-[#5B586B]">
              Cluster {clusterIdx + 1} of {clusters.length} · Match:{' '}
              <span className="rounded-md bg-[#FFE4E6] text-[#9F1239] px-2 py-0.5 font-extrabold">
                {activeCluster.reason}
              </span>
            </div>
            <div className="flex gap-1.5">
              {clusters.slice(0, 8).map((c, idx) => (
                <button
                  key={c.key + idx}
                  type="button"
                  onClick={() => {
                    setClusterIdx(idx);
                    setChoices({});
                  }}
                  className={`h-7 px-2.5 rounded-lg text-xs font-bold border ${
                    idx === clusterIdx
                      ? 'bg-[#D7FF40] text-[#14121E] border-[#14121E]'
                      : 'bg-[#F5F2EB] text-[#5B586B] border-[#14121E]/20'
                  }`}
                >
                  #{idx + 1}
                </button>
              ))}
            </div>
          </div>

          {primary && secondary && (
            <div className="overflow-x-auto rounded-xl border border-[#14121E]/20">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[#F5F2EB] border-b border-[#14121E]/15">
                    <th className="py-2 px-3 text-left font-extrabold text-[#5B586B]">Field</th>
                    <th className="py-2 px-3 text-left font-extrabold text-[#0F766E]">Keep (Primary)</th>
                    <th className="py-2 px-3 text-left font-extrabold text-[#6D28D9]">Duplicate (Merge In)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#14121E]/10">
                  {MERGE_FIELDS.map(({ key, label }) => {
                    const selected = choices[key] || 'primary';
                    return (
                      <tr key={key}>
                        <td className="py-2 px-3 font-bold text-[#5B586B]">{label}</td>
                        <td className="py-2 px-3">
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="radio"
                              name={`merge-${key}`}
                              checked={selected === 'primary'}
                              onChange={() => setChoices((prev) => ({ ...prev, [key]: 'primary' }))}
                              className="accent-[#0D9488]"
                            />
                            <span className="font-semibold text-[#14121E]">
                              {String(primary[key] || '—')}
                            </span>
                          </label>
                        </td>
                        <td className="py-2 px-3">
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="radio"
                              name={`merge-${key}`}
                              checked={selected === 'secondary'}
                              onChange={() => setChoices((prev) => ({ ...prev, [key]: 'secondary' }))}
                              className="accent-[#7C3AED]"
                            />
                            <span className="font-semibold text-[#14121E]">
                              {String(secondary[key] || '—')}
                            </span>
                          </label>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={onClose} className="studio-btn-outline px-4 py-2 text-xs">
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConfirmMerge()}
              className="studio-btn-primary px-4 py-2 text-xs disabled:opacity-60"
            >
              <GitMerge className="w-3.5 h-3.5" />
              {busy ? 'Merging...' : 'Merge & Combine History'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

interface EmailAliasGatewayModalProps {
  open: boolean;
  onClose: () => void;
  ownerId: string;
  generatedBy: string;
  onCreateLead: (lead: Omit<LeadContact, 'id'>, chatterSummary: string) => Promise<void>;
}

export function EmailAliasGatewayModal({
  open,
  onClose,
  ownerId,
  generatedBy,
  onCreateLead,
}: EmailAliasGatewayModalProps) {
  const [alias, setAlias] = useState('sales@desimuchads.com');
  const [rawEmail, setRawEmail] = useState('');
  const [busy, setBusy] = useState(false);

  const preview = useMemo(
    () => (rawEmail.trim() ? parseInboundEmailToLead(rawEmail, alias) : null),
    [rawEmail, alias],
  );
  const enrichment = useMemo(
    () => (preview ? enrichLeadFromDomainOrEmail(preview.email, preview.businessName) : null),
    [preview],
  );

  const handleCreate = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      let notes = `[EMAIL_ALIAS: ${preview.aliasAddress}] Subject: ${preview.subject}\n${preview.body}`;
      if (enrichment?.isCorporate) {
        notes = `${notes}\n${enrichment.enrichmentSummary}`;
      }
      if (preview.utm) {
        notes = encodeUtmTagNote(notes, preview.utm);
      }
      await onCreateLead(
        {
          ownerId,
          businessName: preview.businessName,
          contactPerson: preview.contactPerson,
          phone: preview.phone,
          email: preview.email,
          area: '',
          category: enrichment?.industryGuess || '',
          source: preview.suggestedSource,
          generatedBy,
          status: 'new',
          followUpDate: new Date().toISOString().slice(0, 10),
          estimatedValue: 30000,
          website: enrichment?.website || '',
          companyAbout: enrichment?.enrichmentSummary || '',
          notes: notes.slice(0, 990),
        },
        preview.chatterSummary,
      );
      setRawEmail('');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Email Alias-to-Lead Gateway"
      subtitle="Convert emails forwarded to sales@desimuchads.com straight into enriched leads + threaded Chatter messages."
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        <div className="rounded-xl bg-[#EDE9FE] border border-[#7C3AED]/30 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-bold text-[#6D28D9]">
            <Mail className="w-4 h-4 shrink-0" />
            <span>Active Alias: {alias}</span>
          </div>
          <input
            type="text"
            value={alias}
            onChange={(e) => setAlias(e.target.value)}
            aria-label="Inbound sales email alias"
            className="studio-input w-56 py-1 px-2 text-xs font-mono"
          />
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-extrabold text-[#14121E]">
            Paste Raw Email or Inquiry Header
          </span>
          <textarea
            rows={5}
            value={rawEmail}
            onChange={(e) => setRawEmail(e.target.value)}
            placeholder={`From: Neha Kapoor <neha@bloomsalon.in>\nTo: sales@desimuchads.com\nSubject: Looking for 12 Reels + Meta Ads\nHi team, call me on +91 98765 01234. https://desimuchads.com?utm_source=meta&utm_medium=cpc&utm_campaign=salon`}
            className="studio-input font-mono text-xs"
          />
        </label>

        {preview && (
          <div className="rounded-xl bg-[#F5F2EB] border border-[#14121E]/20 p-3.5 space-y-2 text-xs">
            <div className="flex items-center gap-1.5 font-extrabold text-[#0F766E]">
              <Sparkles className="w-3.5 h-3.5" />
              Auto-Parsed &amp; Enriched Lead Preview
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><strong className="text-[#5B586B]">Business:</strong> <span className="text-[#14121E] font-bold">{preview.businessName}</span></div>
              <div><strong className="text-[#5B586B]">Contact:</strong> <span className="text-[#14121E] font-bold">{preview.contactPerson}</span></div>
              <div><strong className="text-[#5B586B]">Email:</strong> <span className="text-[#14121E]">{preview.email || '—'}</span></div>
              <div><strong className="text-[#5B586B]">Phone:</strong> <span className="text-[#14121E]">{preview.phone || '—'}</span></div>
              <div><strong className="text-[#5B586B]">Industry:</strong> <span className="text-[#6D28D9] font-bold">{enrichment?.industryGuess}</span></div>
              <div><strong className="text-[#5B586B]">UTM Tag:</strong> <span className="text-[#0F766E] font-mono">{preview.utm ? `${preview.utm.source} / ${preview.utm.campaign}` : 'None'}</span></div>
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="studio-btn-outline px-4 py-2 text-xs">
            Cancel
          </button>
          <button
            type="button"
            disabled={!preview || busy}
            onClick={() => void handleCreate()}
            className="studio-btn-primary px-4 py-2 text-xs disabled:opacity-60"
          >
            <Mail className="w-3.5 h-3.5" />
            {busy ? 'Creating...' : 'Convert Email to Lead'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

interface LeadRoutingRulesModalProps {
  open: boolean;
  onClose: () => void;
  rules: AssignmentRule[];
  onSaveRules: (next: AssignmentRule[]) => void;
  onCreateRule?: (rule: AssignmentRule) => Promise<void>;
  onUpdateRule?: (id: string, patch: Partial<AssignmentRule>) => Promise<void>;
  onDeleteRule?: (id: string) => Promise<void>;
  isCloudSynced?: boolean;
  canDelete?: boolean;
  legacyRulesCount?: number;
  onMigrateLegacyRules?: () => Promise<void>;
  leads: LeadContact[];
  members: TeamMember[];
  leaveRequests: LeaveRequest[];
  todayIso: string;
  onBulkAssign: (updates: { lead: LeadContact; assignee: string }[]) => Promise<void>;
}

export function LeadRoutingRulesModal({
  open,
  onClose,
  rules,
  onSaveRules,
  onCreateRule,
  onUpdateRule,
  onDeleteRule,
  isCloudSynced = false,
  canDelete = true,
  legacyRulesCount = 0,
  onMigrateLegacyRules,
  leads,
  members,
  leaveRequests,
  todayIso,
  onBulkAssign,
}: LeadRoutingRulesModalProps) {
  const [label, setLabel] = useState('');
  const [matchField, setMatchField] = useState<AssignmentRule['matchField']>('area');
  const [matchValue, setMatchValue] = useState('');
  const [assigneeName, setAssigneeName] = useState('');
  const [busy, setBusy] = useState(false);

  const unassignedLeads = useMemo(
    () =>
      leads.filter(
        (l) =>
          l.status !== 'converted' &&
          l.status !== 'not_interested' &&
          (!l.generatedBy.trim() || l.generatedBy.toLowerCase() === 'unassigned'),
      ),
    [leads],
  );

  const handleAddRule = async () => {
    if (!label.trim() || !matchValue.trim() || !assigneeName.trim()) return;
    const newRule: AssignmentRule = {
      id: `rule_${Date.now()}`,
      label: label.trim(),
      matchField,
      matchValue: matchValue.trim(),
      assigneeName: assigneeName.trim(),
      active: true,
    };
    if (onCreateRule) {
      await onCreateRule(newRule);
    } else {
      onSaveRules([...rules, newRule]);
    }
    setLabel('');
    setMatchValue('');
    setAssigneeName('');
  };

  const handleRunRouting = async () => {
    if (unassignedLeads.length === 0) return;
    setBusy(true);
    try {
      const updates = unassignedLeads.map((lead) => ({
        lead,
        assignee: suggestLeadAssignee(lead, rules, members, leaveRequests, todayIso).assignee,
      }));
      await onBulkAssign(updates);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Rule-Based Lead Assignment"
      subtitle="Route incoming leads by territory, industry, source, or deal value while skipping reps on approved leave."
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {isCloudSynced && (
            <span className="inline-flex items-center gap-1 rounded-md border border-[#14121E]/25 bg-[#CCFBF1] px-2 py-0.5 text-[10px] font-bold text-[#0F766E]">
              <Cloud className="w-3 h-3" /> Live Firestore Sync across all reps
            </span>
          )}
          {legacyRulesCount > 0 && onMigrateLegacyRules && (
            <button
              type="button"
              onClick={() => void onMigrateLegacyRules()}
              className="studio-btn-outline px-2.5 py-1 text-[11px]"
            >
              <Upload className="w-3 h-3" /> Sync {legacyRulesCount} Local Rule(s)
            </button>
          )}
        </div>

        <div className="space-y-2">
          {rules.map((rule) => (
            <div
              key={rule.id}
              className="rounded-xl border border-[#14121E]/15 bg-[#F5F2EB] p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <div className="font-extrabold text-[#14121E] flex items-center gap-1.5">
                  <Route className="w-3.5 h-3.5 text-[#7C3AED]" />
                  {rule.label}
                </div>
                <div className="text-[#5B586B] mt-0.5">
                  If <strong>{rule.matchField}</strong> matches <strong>{rule.matchValue}</strong>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  list="routing-rep-options"
                  value={rule.assigneeName}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    if (onUpdateRule) {
                      void onUpdateRule(rule.id, { assigneeName: nextName });
                    } else {
                      onSaveRules(
                        rules.map((r) =>
                          r.id === rule.id ? { ...r, assigneeName: nextName } : r,
                        ),
                      );
                    }
                  }}
                  placeholder="Assign to rep"
                  className="studio-input w-40 py-1 px-2 text-xs"
                />
                {canDelete && (
                  <button
                    type="button"
                    aria-label={`Remove rule ${rule.label}`}
                    onClick={() => {
                      if (onDeleteRule) {
                        void onDeleteRule(rule.id);
                      } else {
                        onSaveRules(rules.filter((r) => r.id !== rule.id));
                      }
                    }}
                    className="p-1.5 rounded-lg text-[#9F1239] hover:bg-[#FFE4E6]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <datalist id="routing-rep-options">
          {members.map((m) => (
            <option key={m.id} value={m.name} />
          ))}
        </datalist>

        <div className="rounded-xl border border-[#14121E]/15 p-3 space-y-2">
          <div className="text-xs font-extrabold text-[#14121E]">Add New Routing Rule</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              placeholder="Rule name (e.g., South Kolkata)"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="studio-input text-xs py-1.5"
            />
            <select
              value={matchField}
              onChange={(e) => setMatchField(e.target.value as AssignmentRule['matchField'])}
              className="studio-input text-xs py-1.5"
            >
              <option value="area">Territory / Area</option>
              <option value="category">Industry / Category</option>
              <option value="source">Lead Source</option>
              <option value="minValue">Minimum Value (₹)</option>
            </select>
            <input
              type="text"
              placeholder="Match keywords (comma-separated)"
              value={matchValue}
              onChange={(e) => setMatchValue(e.target.value)}
              className="studio-input text-xs py-1.5"
            />
            <input
              type="text"
              list="routing-rep-options"
              placeholder="Rep name"
              value={assigneeName}
              onChange={(e) => setAssigneeName(e.target.value)}
              className="studio-input text-xs py-1.5"
            />
          </div>
          <button type="button" onClick={() => void handleAddRule()} className="studio-btn-outline px-3 py-1.5 text-xs">
            <Plus className="w-3.5 h-3.5" />
            Add Rule
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#14121E]/15">
          <span className="text-xs font-bold text-[#5B586B] flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" />
            {unassignedLeads.length} unassigned active lead{unassignedLeads.length === 1 ? '' : 's'}
          </span>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="studio-btn-outline px-4 py-2 text-xs">
              Done
            </button>
            <button
              type="button"
              disabled={unassignedLeads.length === 0 || busy}
              onClick={() => void handleRunRouting()}
              className="studio-btn-pop px-4 py-2 text-xs disabled:opacity-60"
            >
              <Route className="w-3.5 h-3.5" />
              {busy ? 'Assigning...' : `Auto-Assign ${unassignedLeads.length} Leads`}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
