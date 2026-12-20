import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  MessageCircle,
  Phone,
  Plus,
  Trash2,
  UserCheck,
  Wallet,
} from 'lucide-react';
import type { CurrencyCode } from '../types/erp';
import {
  buildFreelancerWhatsAppUrl,
  computeFreelancerPendingBalance,
  computeFreelancerSummary,
  loadOpsStore,
  saveOpsStore,
  type FreelancerRecord,
  type FreelancerSpecialty,
} from '../utils/agencyOpsSuite';
import { formatCurrencyExact, generateSafeId } from '../utils/erpCalculations';

interface FreelancerDirectoryPanelProps {
  ownerId: string;
  agencyName: string;
  currency: CurrencyCode;
  isOwnerView?: boolean;
}

const SPECIALTIES: FreelancerSpecialty[] = [
  'Video Editor',
  'Photographer',
  'Videographer',
  'Influencer',
  'Voice-Over Artist',
  'Graphic Designer',
  'Copywriter',
  'Other',
];

export function FreelancerDirectoryPanel({
  ownerId,
  agencyName,
  currency,
  isOwnerView = true,
}: FreelancerDirectoryPanelProps) {
  const [freelancers, setFreelancers] = useState<FreelancerRecord[]>(() =>
    loadOpsStore<FreelancerRecord[]>('freelancers', ownerId, []),
  );
  const [adding, setAdding] = useState(false);
  const [filterSpec, setFilterSpec] = useState<'all' | FreelancerSpecialty>('all');

  const [form, setForm] = useState({
    name: '',
    specialty: 'Video Editor' as FreelancerSpecialty,
    phone: '',
    email: '',
    rateLabel: '',
    gstOrPan: '',
    upiId: '',
    deliverablesOwed: '',
    totalAgreed: '',
    totalPaid: '',
    notes: '',
  });

  useEffect(() => {
    saveOpsStore('freelancers', ownerId, freelancers);
  }, [ownerId, freelancers]);

  const summary = useMemo(() => computeFreelancerSummary(freelancers), [freelancers]);
  const visible = useMemo(
    () =>
      filterSpec === 'all'
        ? freelancers
        : freelancers.filter((f) => f.specialty === filterSpec),
    [freelancers, filterSpec],
  );

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const agreed = Math.max(0, Number(form.totalAgreed) || 0);
    const paid = Math.max(0, Number(form.totalPaid) || 0);
    const rec: FreelancerRecord = {
      id: generateSafeId('frl'),
      name: form.name.trim(),
      specialty: form.specialty,
      phone: form.phone.trim(),
      email: form.email.trim(),
      rateLabel: form.rateLabel.trim(),
      gstOrPan: form.gstOrPan.trim().toUpperCase(),
      upiId: form.upiId.trim(),
      deliverablesOwed: form.deliverablesOwed.trim(),
      totalAgreed: agreed,
      totalPaid: paid,
      status: agreed > 0 && paid >= agreed ? 'settled' : 'active',
      notes: form.notes.trim(),
    };
    setFreelancers((prev) => [rec, ...prev]);
    setForm({
      name: '',
      specialty: 'Video Editor',
      phone: '',
      email: '',
      rateLabel: '',
      gstOrPan: '',
      upiId: '',
      deliverablesOwed: '',
      totalAgreed: '',
      totalPaid: '',
      notes: '',
    });
    setAdding(false);
  };

  const handleMarkSettled = (id: string) => {
    setFreelancers((prev) =>
      prev.map((f) =>
        f.id === id ? { ...f, totalPaid: f.totalAgreed, status: 'settled' } : f,
      ),
    );
  };

  return (
    <div className="space-y-4">
      {/* Header + Summary */}
      <div className="studio-card bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] text-[#14121E] flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-extrabold text-[#14121E]">
                Freelancer &amp; Vendor Directory
              </h3>
              <p className="text-xs text-[#5B586B]">
                Separate roster from full-time HR for editors, photographers, influencers &amp; VO artists — rates, GST/PAN, deliverables, and pending payouts.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAdding((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[var(--studio-accent)] px-3.5 py-2 text-xs font-extrabold text-[var(--studio-accent-fg)] shadow-[2px_2px_0_#14121E]"
          >
            <Plus className="w-4 h-4" />
            {adding ? 'Close' : 'Add Freelancer'}
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl border border-[#14121E]/20 bg-[#FFFBF4] p-3">
            <div className="text-[10px] font-black uppercase text-[#5B586B]">Roster Size</div>
            <div className="font-display text-lg font-black text-[#14121E]">{summary.count}</div>
          </div>
          <div className="rounded-xl border border-[#14121E]/20 bg-[#FFFBF4] p-3">
            <div className="text-[10px] font-black uppercase text-[#5B586B]">Total Agreed</div>
            <div className="font-mono text-sm sm:text-base font-black text-[#14121E]">
              {formatCurrencyExact(summary.totalAgreed, currency)}
            </div>
          </div>
          <div className="rounded-xl border border-[#14121E]/20 bg-[#F0FDFA] p-3">
            <div className="text-[10px] font-black uppercase text-[#0F766E]">Paid Out</div>
            <div className="font-mono text-sm sm:text-base font-black text-[#0F766E]">
              {formatCurrencyExact(summary.totalPaid, currency)}
            </div>
          </div>
          <div className="rounded-xl border border-[#14121E]/20 bg-[#FFE4E6] p-3">
            <div className="text-[10px] font-black uppercase text-[#9F1239]">Pending Payout</div>
            <div className="font-mono text-sm sm:text-base font-black text-[#9F1239]">
              {formatCurrencyExact(summary.totalPending, currency)}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setFilterSpec('all')}
            className={`rounded-lg border border-[#14121E] px-2.5 py-1 text-[11px] font-extrabold ${
              filterSpec === 'all' ? 'bg-[#D7FF40] text-[#14121E]' : 'bg-white text-[#14121E]'
            }`}
          >
            All ({freelancers.length})
          </button>
          {SPECIALTIES.filter((s) => freelancers.some((f) => f.specialty === s)).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setFilterSpec(s)}
              className={`rounded-lg border border-[#14121E] px-2.5 py-1 text-[11px] font-extrabold ${
                filterSpec === s ? 'bg-[#D7FF40] text-[#14121E]' : 'bg-white text-[#14121E]'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {adding && (
        <form onSubmit={handleAdd} className="studio-card bg-white p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Full Name *"
              className="studio-input text-xs"
            />
            <select
              value={form.specialty}
              onChange={(e) => setForm({ ...form, specialty: e.target.value as FreelancerSpecialty })}
              className="studio-input text-xs"
            >
              {SPECIALTIES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <input
              type="tel"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="Phone / WhatsApp"
              className="studio-input text-xs"
            />
            <input
              type="text"
              value={form.rateLabel}
              onChange={(e) => setForm({ ...form, rateLabel: e.target.value })}
              placeholder="Rate (e.g. ₹3,500 / reel)"
              className="studio-input text-xs"
            />
            <input
              type="text"
              value={form.gstOrPan}
              onChange={(e) => setForm({ ...form, gstOrPan: e.target.value })}
              placeholder="PAN / GSTIN"
              className="studio-input text-xs font-mono"
            />
            <input
              type="text"
              value={form.upiId}
              onChange={(e) => setForm({ ...form, upiId: e.target.value })}
              placeholder="UPI ID (for payout)"
              className="studio-input text-xs font-mono"
            />
            <input
              type="text"
              value={form.deliverablesOwed}
              onChange={(e) => setForm({ ...form, deliverablesOwed: e.target.value })}
              placeholder="Deliverables owed"
              className="studio-input text-xs"
            />
            <input
              type="number"
              min="0"
              value={form.totalAgreed}
              onChange={(e) => setForm({ ...form, totalAgreed: e.target.value })}
              placeholder={`Total Agreed (${currency})`}
              className="studio-input text-xs font-mono"
            />
            <input
              type="number"
              min="0"
              value={form.totalPaid}
              onChange={(e) => setForm({ ...form, totalPaid: e.target.value })}
              placeholder={`Paid So Far (${currency})`}
              className="studio-input text-xs font-mono"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAdding(false)} className="studio-btn-outline px-3 py-1.5 text-xs">
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-4 py-1.5 text-xs font-extrabold text-[#14121E]"
            >
              Save Freelancer
            </button>
          </div>
        </form>
      )}

      {visible.length === 0 ? (
        <div className="studio-card bg-white p-8 text-center space-y-2">
          <Wallet className="w-8 h-8 mx-auto text-[#5B586B]" />
          <div className="font-display text-sm font-extrabold text-[#14121E]">
            No freelancers listed yet
          </div>
          <p className="text-xs text-[#5B586B]">
            Add freelancers manually above or bulk-load them via Finance → Smart CSV Importer.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {visible.map((f) => {
            const pending = computeFreelancerPendingBalance(f);
            return (
              <div key={f.id} className="studio-card bg-white p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-display text-sm font-extrabold text-[#14121E]">
                        {f.name}
                      </span>
                      <span className="rounded-md border border-[#14121E] bg-[#E0E7FF] px-2 py-0.5 text-[10px] font-black text-[#1E3A8A]">
                        {f.specialty}
                      </span>
                    </div>
                    {f.rateLabel && (
                      <div className="text-[11px] font-bold text-[#6D28D9] mt-0.5">{f.rateLabel}</div>
                    )}
                  </div>
                  <span
                    className={`rounded-md border border-[#14121E] px-2 py-0.5 text-[10px] font-black uppercase ${
                      pending <= 0 ? 'bg-[#CCFBF1] text-[#0F766E]' : 'bg-[#FEF3C7] text-[#92400E]'
                    }`}
                  >
                    {pending <= 0 ? 'Settled' : 'Pending'}
                  </span>
                </div>

                {f.deliverablesOwed && (
                  <div className="text-xs text-[#14121E] bg-[#FFFBF4] rounded-lg border border-[#14121E]/15 px-2.5 py-1.5">
                    <strong>Deliverables:</strong> {f.deliverablesOwed}
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 text-[11px] font-mono">
                  <div>
                    <div className="text-[10px] text-[#5B586B] font-sans uppercase">Agreed</div>
                    <div className="font-bold text-[#14121E]">
                      {formatCurrencyExact(f.totalAgreed, currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#5B586B] font-sans uppercase">Paid</div>
                    <div className="font-bold text-[#0F766E]">
                      {formatCurrencyExact(f.totalPaid, currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#5B586B] font-sans uppercase">Due</div>
                    <div className="font-bold text-[#9F1239]">
                      {formatCurrencyExact(pending, currency)}
                    </div>
                  </div>
                </div>

                {(f.gstOrPan || f.upiId) && (
                  <div className="flex flex-wrap gap-3 text-[10px] font-mono text-[#5B586B]">
                    {f.gstOrPan && <span>PAN/GST: {f.gstOrPan}</span>}
                    {f.upiId && <span>UPI: {f.upiId}</span>}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#14121E]/10">
                  {f.phone && (
                    <a
                      href={`tel:${f.phone}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#14121E] bg-white px-2.5 py-1 text-[11px] font-extrabold text-[#14121E]"
                    >
                      <Phone className="w-3 h-3" />
                      Call
                    </a>
                  )}
                  <a
                    href={buildFreelancerWhatsAppUrl(f, agencyName)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-[#14121E] bg-[#25D366] px-2.5 py-1 text-[11px] font-extrabold text-[#14121E]"
                  >
                    <MessageCircle className="w-3 h-3" />
                    WhatsApp
                  </a>
                  {isOwnerView && pending > 0 && (
                    <button
                      type="button"
                      onClick={() => handleMarkSettled(f.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#14121E] bg-[#D7FF40] px-2.5 py-1 text-[11px] font-extrabold text-[#14121E]"
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      Mark Paid
                    </button>
                  )}
                  {isOwnerView && (
                    <button
                      type="button"
                      aria-label={`Remove ${f.name}`}
                      onClick={() => setFreelancers((prev) => prev.filter((x) => x.id !== f.id))}
                      className="ml-auto rounded-lg border border-[#14121E] bg-[#FFE4E6] p-1 text-[#9F1239]"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
