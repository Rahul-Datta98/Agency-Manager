import React, { useRef, useState } from 'react';
import { Camera, CheckCircle2, Image as ImageIcon, Loader2, Trash2 } from 'lucide-react';
import type { Client, CurrencyCode, Expense, ExpenseCategory } from '../types/erp';
import { EXPENSE_CATEGORIES } from '../types/erp';
import { compressReceiptFile, saveLocalReceiptImage } from '../utils/agencyOpsSuite';
import { formatCurrencyExact, generateSafeId, sanitizeText } from '../utils/erpCalculations';
import { getTodayIsoLocal } from '../utils/recurringExpenses';
import { Modal } from './Modal';

interface ExpenseClaimModalProps {
  open: boolean;
  onClose: () => void;
  ownerId: string;
  currency: CurrencyCode;
  clients: Client[];
  actorName?: string;
  prefillVendor?: string;
  prefillAmount?: number | null;
  prefillNotes?: string;
  onSubmitExpense: (exp: Expense, receiptSavedLocally: boolean) => Promise<void>;
  onQueueOffline?: (label: string, payload: Record<string, unknown>) => void;
}

export function ExpenseClaimModal({
  open,
  onClose,
  ownerId,
  currency,
  clients,
  actorName = 'Staff',
  prefillVendor = '',
  prefillAmount = null,
  prefillNotes = '',
  onSubmitExpense,
  onQueueOffline,
}: ExpenseClaimModalProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [vendor, setVendor] = useState(prefillVendor);
  const [amount, setAmount] = useState(prefillAmount ? String(prefillAmount) : '');
  const [category, setCategory] = useState<ExpenseCategory>('Production');
  const [clientId, setClientId] = useState<string>('overhead');
  const [date, setDate] = useState(() => getTodayIsoLocal());
  const [billable, setBillable] = useState(false);
  const [notes, setNotes] = useState(prefillNotes);
  const [receiptDataUrl, setReceiptDataUrl] = useState<string>('');
  const [receiptMeta, setReceiptMeta] = useState<string>('');
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setCompressing(true);
    try {
      const res = await compressReceiptFile(file, 840, 0.65);
      setReceiptDataUrl(res.dataUrl);
      setReceiptMeta(`${res.width}×${res.height}px · ~${res.approxKb} KB compressed`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not compress receipt photo.');
    } finally {
      setCompressing(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const numAmt = Number(amount);
    if (!vendor.trim()) {
      setError('Enter the merchant or vendor name.');
      return;
    }
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      setError('Enter a valid amount greater than zero.');
      return;
    }

    const matchedClient = clients.find((c) => c.id === clientId);
    const expenseId = generateSafeId('exp');
    const cleanNotes = sanitizeText(
      `[Receipt Claim · ${actorName}]${receiptDataUrl ? ' [Photo Attached]' : ''} ${notes.trim()}`,
      300,
    );

    const exp: Expense = {
      id: expenseId,
      ownerId,
      clientId: matchedClient?.id || 'overhead',
      clientName: matchedClient?.name || 'Agency Overhead',
      vendor: sanitizeText(vendor.trim(), 80),
      category,
      amount: Math.round(numAmt * 100) / 100,
      date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : getTodayIsoLocal(),
      billableToClient: billable && Boolean(matchedClient),
      status: 'pending',
      notes: cleanNotes,
    };

    const receiptSavedLocally = receiptDataUrl ? saveLocalReceiptImage(expenseId, receiptDataUrl) : false;

    if (typeof navigator !== 'undefined' && !navigator.onLine && onQueueOffline) {
      onQueueOffline(`Expense: ${exp.vendor} (${formatCurrencyExact(exp.amount, currency)})`, {
        expense: exp,
      });
      setVendor('');
      setAmount('');
      setNotes('');
      setReceiptDataUrl('');
      setReceiptMeta('');
      onClose();
      return;
    }

    setSubmitting(true);
    try {
      await onSubmitExpense(exp, receiptSavedLocally);
      setVendor('');
      setAmount('');
      setNotes('');
      setReceiptDataUrl('');
      setReceiptMeta('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit expense claim.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Snap Receipt & Claim Expense" maxWidthClass="max-w-lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-xs text-[#5B586B]">
          Snap or upload a bill photo. It is compressed automatically in your browser and routed straight to the Owner Approval Inbox and client profitability ledger.
        </p>

        {/* Camera Capture Box */}
        <div className="rounded-2xl border-2 border-dashed border-[#14121E]/40 bg-[#FFFBF4] p-4 text-center space-y-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={handleFileChange}
          />
          {receiptDataUrl ? (
            <div className="space-y-2">
              <img
                src={receiptDataUrl}
                alt="Compressed receipt preview"
                className="max-h-48 mx-auto rounded-xl border-2 border-[#14121E] object-contain bg-white"
              />
              <div className="flex items-center justify-center gap-2 text-[11px] font-bold text-[#0F766E]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {receiptMeta}
              </div>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="studio-btn-outline px-3 py-1.5 text-xs"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Retake
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReceiptDataUrl('');
                    setReceiptMeta('');
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border-2 border-[#14121E] bg-[#FFE4E6] px-3 py-1.5 text-xs font-extrabold text-[#9F1239]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2 py-2">
              <div className="h-11 w-11 mx-auto rounded-2xl border-2 border-[#14121E] bg-[#D7FF40] text-[#14121E] flex items-center justify-center">
                {compressing ? <Loader2 className="w-5 h-5 animate-spin" /> : <Camera className="w-5 h-5" />}
              </div>
              <div className="text-xs font-extrabold text-[#14121E]">
                {compressing ? 'Compressing bill photo...' : 'Tap to snap a receipt or pick an image'}
              </div>
              <button
                type="button"
                disabled={compressing}
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-white px-4 py-2 text-xs font-extrabold text-[#14121E] shadow-[2px_2px_0_#14121E] hover:bg-[#D7FF40] transition"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                Open Camera / Gallery
              </button>
              <div className="text-[10px] text-[#5B586B]">
                Auto-compressed locally (~60–180 KB JPEG) · Zero storage cost
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#14121E] mb-1">
              Merchant / Vendor *
            </label>
            <input
              type="text"
              required
              value={vendor}
              onChange={(e) => setVendor(e.target.value)}
              placeholder="e.g. Uber, Studio Props, Café"
              className="studio-input text-xs"
              maxLength={80}
            />
          </div>
          <div>
            <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#14121E] mb-1">
              Amount ({currency}) *
            </label>
            <input
              type="number"
              required
              min="1"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="e.g. 650"
              className="studio-input text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#14121E] mb-1">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
              className="studio-input text-xs"
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#14121E] mb-1">
              Expense Date
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="studio-input text-xs font-mono"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#14121E] mb-1">
            Tag Client / Project
          </label>
          <select
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            className="studio-input text-xs"
          >
            <option value="overhead">Agency Overhead (General)</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {clientId !== 'overhead' && (
          <label className="inline-flex items-center gap-2 text-xs font-bold text-[#14121E] cursor-pointer">
            <input
              type="checkbox"
              checked={billable}
              onChange={(e) => setBillable(e.target.checked)}
              className="h-4 w-4 rounded border-2 border-[#14121E]"
            />
            Billable pass-through to client invoice
          </label>
        )}

        <div>
          <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#14121E] mb-1">
            Purpose / Notes
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Props for Monsoon campaign shoot"
            className="studio-input text-xs"
            maxLength={220}
          />
        </div>

        {error && (
          <div className="rounded-xl border-2 border-[#9F1239] bg-[#FFE4E6] px-3 py-2 text-xs font-bold text-[#9F1239]">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="studio-btn-outline px-4 py-2 text-xs">
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || compressing}
            className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[var(--studio-accent)] px-4 py-2 text-xs font-extrabold text-[var(--studio-accent-fg)] shadow-[3px_3px_0_#14121E] hover:brightness-95 transition disabled:opacity-60"
          >
            <CheckCircle2 className="w-4 h-4" />
            {submitting ? 'Submitting...' : 'Submit for Approval'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
