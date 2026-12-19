import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Eraser,
  FileSignature,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import { Modal } from './Modal';
import type { CurrencyCode, Quotation } from '../types/erp';
import { formatCurrency } from '../utils/erpCalculations';
import {
  encodeQuoteESignNote,
  parseQuoteESignFromNote,
} from '../utils/crmEnterpriseSuite';

interface QuoteESignModalProps {
  quotation: Quotation | null;
  agencyName: string;
  upiId?: string;
  currency: CurrencyCode;
  onClose: () => void;
  onConfirmSigned: (updated: Quotation) => Promise<void>;
}

export function QuoteESignModal({
  quotation,
  agencyName,
  upiId,
  currency,
  onClose,
  onConfirmSigned,
}: QuoteESignModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [hasStroke, setHasStroke] = useState(false);
  const [signerName, setSignerName] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [saving, setSaving] = useState(false);

  if (!quotation) return null;

  const existingSign = parseQuoteESignFromNote(quotation.notes);

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    drawingRef.current = true;
    const { x, y } = getPos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#14121E';
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    setHasStroke(true);
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
  };

  const clearPad = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
  };

  const handleCopyShare = async () => {
    const shareText = [
      `Proposal ${quotation.quoteNumber} from ${agencyName}`,
      `${quotation.title} — Total: ${formatCurrency(quotation.totalAmount, currency)}`,
      `Valid until: ${quotation.validUntil}`,
      upiId ? `Pay advance via UPI: ${upiId}` : '',
      `Reply "APPROVED ${quotation.quoteNumber}" with your full name to confirm.`,
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(shareText);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSignSubmit = async () => {
    const name = signerName.trim();
    if (!name) return;
    setSaving(true);
    try {
      const ref = `ESIGN-${Date.now().toString(36).toUpperCase().slice(-6)}`;
      const updated: Quotation = {
        ...quotation,
        status: quotation.status === 'invoiced' ? 'invoiced' : 'confirmed',
        notes: encodeQuoteESignNote(quotation.notes, {
          signerName: name,
          signedAtIso: new Date().toISOString(),
          reference: ref,
        }),
      };
      await onConfirmSigned(updated);
      setSignerName('');
      clearPad();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(quotation)}
      onClose={onClose}
      title={`Interactive Quote & E-Sign · ${quotation.quoteNumber}`}
      subtitle={`${agencyName} -> ${quotation.clientName}`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Summary Card */}
        <div className="rounded-xl bg-[#F5F2EB] border border-[#14121E]/20 p-4 space-y-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="font-display text-lg font-extrabold text-[#14121E]">
                {quotation.title}
              </div>
              <div className="text-xs text-[#5B586B]">
                Client: <strong>{quotation.clientName}</strong> · Valid until {quotation.validUntil}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] font-bold uppercase text-[#5B586B]">Total Payable</div>
              <div className="font-mono text-2xl font-extrabold text-[#6D28D9] tabular-nums">
                {formatCurrency(quotation.totalAmount, currency)}
              </div>
            </div>
          </div>

          {quotation.lineItems.length > 0 && (
            <ul className="list-disc pl-5 text-xs text-[#14121E] space-y-0.5 pt-2 border-t border-[#14121E]/10">
              {quotation.lineItems.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          )}

          {upiId && (
            <div className="pt-2 border-t border-[#14121E]/10 text-xs font-bold text-[#0F766E]">
              Instant UPI Payment ID: <span className="font-mono">{upiId}</span>
            </div>
          )}
        </div>

        {/* Existing Signature Certificate */}
        {existingSign ? (
          <div className="rounded-xl bg-[#CCFBF1] border border-[#0F766E]/40 p-4 space-y-1">
            <div className="flex items-center gap-2 text-sm font-extrabold text-[#0F766E]">
              <ShieldCheck className="w-5 h-5" />
              Signed &amp; Confirmed Electronically
            </div>
            <div className="text-xs text-[#14121E]">
              Signed by <strong>{existingSign.signerName}</strong> on{' '}
              {existingSign.signedAtIso.slice(0, 10)} · Ref:{' '}
              <span className="font-mono font-bold">{existingSign.reference}</span>
            </div>
          </div>
        ) : (
          <div className="space-y-3 rounded-xl border border-[#14121E]/20 p-4">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#14121E]">
              <FileSignature className="w-4 h-4 text-[#7C3AED]" />
              Customer Acceptance &amp; E-Signature
            </div>
            <input
              type="text"
              value={signerName}
              onChange={(e) => setSignerName(e.target.value)}
              placeholder="Authorized Signer Full Name (e.g., Ritu Verma)"
              className="studio-input text-xs"
            />
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold text-[#5B586B]">
                <span>Draw signature in dark ink below (optional)</span>
                <button
                  type="button"
                  onClick={clearPad}
                  className="inline-flex items-center gap-1 text-[#9F1239] hover:underline"
                >
                  <Eraser className="w-3 h-3" /> Clear
                </button>
              </div>
              <canvas
                ref={canvasRef}
                width={520}
                height={110}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                className="w-full h-24 rounded-lg border-2 border-[#14121E]/35 touch-none cursor-crosshair"
                style={{ backgroundColor: '#FFFFFF' }}
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleCopyShare()}
              className="studio-btn-outline px-3 py-2 text-xs"
            >
              <Copy className="w-3.5 h-3.5" />
              {copiedLink ? 'Copied!' : 'Copy Sign & Pay Summary'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="studio-btn-outline px-3 py-2 text-xs no-print"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
          </div>
          {!existingSign && (
            <button
              type="button"
              disabled={!signerName.trim() || saving}
              onClick={() => void handleSignSubmit()}
              className="studio-btn-pop px-4 py-2 text-xs disabled:opacity-60"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {saving ? 'Confirming...' : hasStroke ? 'Sign & Confirm Order' : 'Approve & Confirm Order'}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
