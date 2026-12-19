import React, { useMemo, useState } from 'react';
import { ClipboardPaste, Plus } from 'lucide-react';
import type { LeadContact } from '../types/erp';
import { generateSafeId, sanitizeText } from '../utils/erpCalculations';
import { parseClipboardLeadText } from '../utils/smartAutomationSuite';
import { Modal } from './Modal';

interface SmartPasteLeadModalProps {
  open: boolean;
  ownerId: string;
  currentUserName: string;
  todayIso: string;
  onClose: () => void;
  onCreateLead: (lead: LeadContact) => Promise<void>;
  onNotify?: (msg: string) => void;
}

export function SmartPasteLeadModal({
  open,
  ownerId,
  currentUserName,
  todayIso,
  onClose,
  onCreateLead,
  onNotify,
}: SmartPasteLeadModalProps) {
  const [rawText, setRawText] = useState('');
  const [saving, setSaving] = useState(false);

  const parsed = useMemo(() => parseClipboardLeadText(rawText), [rawText]);

  const handlePasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setRawText(text);
    } catch {
      onNotify?.('Clipboard read blocked — paste manually in the box below.');
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const biz = sanitizeText(parsed.businessName, 140);
    if (!biz) return;
    setSaving(true);
    try {
      await onCreateLead({
        id: generateSafeId('lead'),
        ownerId,
        businessName: biz,
        contactPerson: sanitizeText(parsed.contactPerson, 100),
        phone: sanitizeText(parsed.phone, 40),
        email: sanitizeText(parsed.email, 120),
        area: sanitizeText(parsed.city, 80),
        category: sanitizeText(parsed.category, 60),
        source: 'WhatsApp',
        generatedBy: sanitizeText(currentUserName, 80) || 'Team',
        status: 'new',
        followUpDate: todayIso,
        estimatedValue: 0,
        website: '',
        notes: sanitizeText(parsed.notes, 600),
      });
      onNotify?.(`Added "${biz}" from smart paste!`);
      setRawText('');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Smart Paste & Parse Lead (Instant)">
      <form onSubmit={(e) => void handleAdd(e)} className="space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-[#5B586B]">
            Paste any WhatsApp message, Instagram bio, or visiting-card text.
          </p>
          <button
            type="button"
            onClick={() => void handlePasteFromClipboard()}
            className="inline-flex items-center gap-1 rounded-lg border border-[#14121E] bg-[#D7FF40] px-2.5 py-1 text-[11px] font-extrabold text-[#14121E]"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            Paste
          </button>
        </div>

        <textarea
          rows={4}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder={'Example:\nChai Craft Cafe Mumbai\nRitu Verma\n+91 98765 43210\nritu@chaicraft.in'}
          className="studio-input text-xs"
        />

        {rawText.trim() && (
          <div className="rounded-xl border border-[#14121E]/20 bg-[#FAF7F0] p-3 grid grid-cols-2 gap-2 text-[11px]">
            <div>
              <span className="font-bold text-[#5B586B]">Business:</span>{' '}
              <span className="font-extrabold text-[#14121E]">{parsed.businessName || '—'}</span>
            </div>
            <div>
              <span className="font-bold text-[#5B586B]">Contact:</span>{' '}
              <span className="font-extrabold text-[#14121E]">{parsed.contactPerson || '—'}</span>
            </div>
            <div>
              <span className="font-bold text-[#5B586B]">Phone:</span>{' '}
              <span className="font-mono font-bold text-[#14121E]">{parsed.phone || '—'}</span>
            </div>
            <div>
              <span className="font-bold text-[#5B586B]">Email:</span>{' '}
              <span className="font-bold text-[#14121E]">{parsed.email || '—'}</span>
            </div>
            <div>
              <span className="font-bold text-[#5B586B]">Category:</span>{' '}
              <span className="font-bold text-[#6D28D9] capitalize">{parsed.category || '—'}</span>
            </div>
            <div>
              <span className="font-bold text-[#5B586B]">City:</span>{' '}
              <span className="font-bold text-[#0F766E] capitalize">{parsed.city || '—'}</span>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="studio-btn-outline px-4 py-2 text-xs">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !parsed.businessName.trim()}
            className="studio-btn-primary px-4 py-2 text-xs disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            {saving ? 'Adding...' : 'Add Lead'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
