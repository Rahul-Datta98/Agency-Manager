import React, { useEffect, useState } from 'react';
import { Send, Sparkles } from 'lucide-react';
import type {
  EmployeeLeadSubmission,
  EmployeeLeadSubmissionUrgency,
  LeadContact,
  LeadContactSource,
} from '../types/erp';
import { LEAD_CONTACT_SOURCES } from '../types/erp';
import {
  buildNewEmployeeLeadSubmission,
  buildSubmissionPatchForResubmit,
} from '../utils/employeeLeadSubmissions';
import { Modal } from './Modal';
import { VoiceCallNoteInput, type VoiceNoteConvertedResult } from './VoiceCallNoteInput';

interface EmployeeSendLeadModalProps {
  open: boolean;
  onClose: () => void;
  ownerId: string;
  currentUserName: string;
  currentUserEmail: string;
  initialLead?: LeadContact | null;
  editingSubmission?: EmployeeLeadSubmission | null;
  onSubmitNew: (submission: EmployeeLeadSubmission) => Promise<void>;
  onResubmit?: (id: string, patch: Partial<EmployeeLeadSubmission>) => Promise<void>;
  onNotify?: (msg: string) => void;
}

const URGENCY_OPTIONS: { value: EmployeeLeadSubmissionUrgency; label: string; activeCls: string }[] = [
  { value: 'urgent', label: 'Urgent / Hot', activeCls: 'bg-[#FF5C35] text-white border-[#14121E]' },
  { value: 'normal', label: 'Normal', activeCls: 'bg-[#14121E] text-[#D7FF40] border-[#14121E]' },
  { value: 'low', label: 'Low', activeCls: 'bg-slate-200 text-[#14121E] border-[#14121E]' },
];

export const EmployeeSendLeadModal: React.FC<EmployeeSendLeadModalProps> = ({
  open,
  onClose,
  ownerId,
  currentUserName,
  currentUserEmail,
  initialLead = null,
  editingSubmission = null,
  onSubmitNew,
  onResubmit,
  onNotify,
}) => {
  const [businessName, setBusinessName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [area, setArea] = useState('');
  const [category, setCategory] = useState('');
  const [source, setSource] = useState<LeadContactSource>('Team Member');
  const [estimatedValue, setEstimatedValue] = useState('');
  const [website, setWebsite] = useState('');
  const [notes, setNotes] = useState('');
  const [urgency, setUrgency] = useState<EmployeeLeadSubmissionUrgency>('normal');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    if (editingSubmission) {
      setBusinessName(editingSubmission.businessName);
      setContactPerson(editingSubmission.contactPerson);
      setPhone(editingSubmission.phone);
      setEmail(editingSubmission.email);
      setArea(editingSubmission.area);
      setCategory(editingSubmission.category);
      setSource(editingSubmission.source);
      setEstimatedValue(
        editingSubmission.estimatedValue > 0 ? String(editingSubmission.estimatedValue) : '',
      );
      setWebsite(editingSubmission.website);
      setNotes(editingSubmission.notes);
      setUrgency(editingSubmission.urgency);
    } else if (initialLead) {
      setBusinessName(initialLead.businessName);
      setContactPerson(initialLead.contactPerson || '');
      setPhone(initialLead.phone || '');
      setEmail(initialLead.email || '');
      setArea(initialLead.area || '');
      setCategory(initialLead.category || '');
      setSource(initialLead.source || 'Team Member');
      setEstimatedValue(
        initialLead.estimatedValue > 0 ? String(initialLead.estimatedValue) : '',
      );
      setWebsite(initialLead.website || '');
      setNotes(initialLead.notes || '');
      setUrgency(initialLead.status === 'qualified' ? 'urgent' : 'normal');
    } else {
      setBusinessName('');
      setContactPerson('');
      setPhone('');
      setEmail('');
      setArea('');
      setCategory('');
      setSource('Team Member');
      setEstimatedValue('');
      setWebsite('');
      setNotes('');
      setUrgency('normal');
    }
  }, [open, initialLead, editingSubmission]);

  const handleVoiceNote = (res: VoiceNoteConvertedResult) => {
    setNotes((prev) => {
      const merged = [prev.trim(), res.summaryText.trim()].filter(Boolean).join(' ');
      return merged.slice(0, 1000);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!businessName.trim()) {
      setErrorMsg('Please enter the business or client name.');
      return;
    }

    setSaving(true);
    try {
      const parsedVal = estimatedValue.trim() ? Number(estimatedValue) : 0;
      const draft = {
        businessName,
        contactPerson,
        phone,
        email,
        area,
        category,
        source,
        estimatedValue: Number.isFinite(parsedVal) ? parsedVal : 0,
        website,
        notes,
        urgency,
        sourceLeadId: initialLead?.id || editingSubmission?.sourceLeadId || '',
      };

      if (editingSubmission && onResubmit) {
        const patch = buildSubmissionPatchForResubmit(draft);
        await onResubmit(editingSubmission.id, patch);
        onNotify?.(`Re-sent "${businessName.trim()}" to Owner Review Box.`);
      } else {
        const rec = buildNewEmployeeLeadSubmission({
          ownerId,
          draft,
          submittedByName: currentUserName || 'Team Member',
          submittedByEmail: currentUserEmail,
        });
        await onSubmitNew(rec);
        onNotify?.(`Sent "${rec.businessName}" to Owner Review Box!`);
      }
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send lead to owner.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingSubmission ? 'Update & Re-send Lead to Owner' : 'Send Lead to Owner Review Box'}
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div className="rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] px-3 py-2 text-xs text-[#3C374E] flex items-start gap-2">
          <Sparkles className="h-4 w-4 text-[#7C3AED] shrink-0 mt-0.5" />
          <span>
            Owners review this lead in their separate{' '}
            <strong className="text-[#14121E]">Lead Review Box</strong> and confirm whether to send it
            to <strong className="text-[#14121E]">Follow-Ups</strong> or the{' '}
            <strong className="text-[#14121E]">Sales Pipeline</strong>.
          </span>
        </div>

        {editingSubmission?.ownerNote && (
          <div className="rounded-xl border-2 border-[#E11D48] bg-[#FFE4E6] px-3 py-2 text-xs text-[#9F1239]">
            <span className="font-extrabold">Owner Feedback: </span>
            {editingSubmission.ownerNote}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block sm:col-span-2">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
              Business / Client Name *
            </span>
            <input
              type="text"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="e.g., Spice Route Bistro"
              maxLength={140}
              required
              className="studio-input mt-1 text-sm"
            />
          </label>

          <label className="block">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
              Contact Person
            </span>
            <input
              type="text"
              value={contactPerson}
              onChange={(e) => setContactPerson(e.target.value)}
              placeholder="Owner / Manager name"
              maxLength={100}
              className="studio-input mt-1 text-sm"
            />
          </label>

          <label className="block">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
              Phone / WhatsApp
            </span>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
              maxLength={40}
              className="studio-input mt-1 text-sm"
            />
          </label>

          <label className="block">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
              Email
            </span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="hello@client.com"
              maxLength={160}
              className="studio-input mt-1 text-sm"
            />
          </label>

          <label className="block">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
              Estimated Value (INR)
            </span>
            <input
              type="number"
              min={0}
              max={100000000}
              value={estimatedValue}
              onChange={(e) => setEstimatedValue(e.target.value)}
              placeholder="e.g., 45000"
              className="studio-input mt-1 text-sm font-mono tabular-nums"
            />
          </label>

          <label className="block">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
              Area / City
            </span>
            <input
              type="text"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              placeholder="e.g., Bandra, Kolkata"
              maxLength={140}
              className="studio-input mt-1 text-sm"
            />
          </label>

          <label className="block">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
              Category / Service
            </span>
            <input
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="e.g., Cafe, Fashion, Meta Ads"
              maxLength={80}
              className="studio-input mt-1 text-sm"
            />
          </label>

          <label className="block">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
              Lead Source
            </span>
            <select
              value={source}
              onChange={(e) => setSource(e.target.value as LeadContactSource)}
              className="studio-input mt-1 text-sm bg-white"
            >
              {LEAD_CONTACT_SOURCES.map((src) => (
                <option key={src} value={src}>
                  {src}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
              Website / Instagram
            </span>
            <input
              type="text"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="https://..."
              maxLength={300}
              className="studio-input mt-1 text-sm"
            />
          </label>
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
            Priority for Owner
          </div>
          <div className="flex flex-wrap gap-1.5">
            {URGENCY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setUrgency(opt.value)}
                className={`rounded-lg border-2 px-3 py-1.5 text-xs font-extrabold transition ${
                  urgency === opt.value
                    ? opt.activeCls
                    : 'bg-white text-[#14121E] border-[#14121E]/25 hover:border-[#14121E]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
              Client Notes / What You Discussed
            </span>
          </div>
          <VoiceCallNoteInput
            businessName={businessName || 'New Lead'}
            contactName={contactPerson}
            currentText={notes}
            compact
            onConverted={handleVoiceNote}
            onNotify={onNotify}
          />
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Share why this lead is good, budget hints, or best time for the owner to follow up..."
            maxLength={1000}
            className="studio-input text-sm"
          />
        </div>

        {errorMsg && (
          <div className="rounded-xl border-2 border-[#E11D48] bg-[#FFE4E6] px-3 py-2 text-xs font-bold text-[#9F1239]">
            {errorMsg}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border-2 border-[#14121E] bg-white px-4 py-2 text-xs font-extrabold text-[#14121E]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-4 py-2 text-xs font-extrabold text-[#14121E] shadow-[3px_3px_0_#14121E] hover:-translate-y-0.5 transition disabled:opacity-60"
          >
            <Send className="h-3.5 w-3.5" />
            {saving
              ? 'Sending...'
              : editingSubmission
                ? 'Re-send to Owner Box'
                : 'Send to Owner Box'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
