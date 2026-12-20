import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { ContactRound, Copy, Download, MessageCircle } from 'lucide-react';
import {
  buildVCardString,
  sanitizeVcfFilename,
  type DigitalCardInput,
} from '../utils/agencyOpsSuite';
import { Modal } from './Modal';

interface DigitalBusinessCardModalProps {
  open: boolean;
  onClose: () => void;
  defaultCard: DigitalCardInput;
}

export function DigitalBusinessCardModal({
  open,
  onClose,
  defaultCard,
}: DigitalBusinessCardModalProps) {
  const [card, setCard] = useState<DigitalCardInput>(defaultCard);
  const [qrUrl, setQrUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCard(defaultCard);
  }, [defaultCard, open]);

  const vCardText = buildVCardString(card);

  useEffect(() => {
    let active = true;
    if (!open) return;
    QRCode.toDataURL(vCardText, {
      width: 240,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#14121E', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {
        if (active) setQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [open, vCardText]);

  const handleDownloadVcf = () => {
    const blob = new Blob([vCardText], { type: 'text/vcard;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = sanitizeVcfFilename(card.fullName);
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyInfo = async () => {
    const summary = [
      card.fullName,
      `${card.roleTitle} · ${card.agencyName}`,
      card.phone ? `Phone: ${card.phone}` : '',
      card.email ? `Email: ${card.email}` : '',
      card.website ? `Web: ${card.website}` : '',
      card.upiId ? `UPI: ${card.upiId}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(summary);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const waUrl = `https://wa.me/?text=${encodeURIComponent(
    `${card.fullName} — ${card.roleTitle} @ ${card.agencyName}${card.phone ? `\n📞 ${card.phone}` : ''}${card.email ? `\n✉️ ${card.email}` : ''}${card.website ? `\n🌐 ${card.website}` : ''}`,
  )}`;

  return (
    <Modal open={open} onClose={onClose} title="Digital Business Card (QR + .vcf)" maxWidthClass="max-w-xl">
      <div className="space-y-4">
        <div className="rounded-2xl border-2 border-[#14121E] bg-[#14121E] p-5 text-[#F4F1EA] flex flex-col sm:flex-row items-center gap-5">
          <div className="rounded-xl border-2 border-[#D7FF40] bg-white p-2 shrink-0">
            {qrUrl ? (
              <img
                src={qrUrl}
                alt={`Contact QR for ${card.fullName}`}
                className="w-36 h-36"
              />
            ) : (
              <div className="w-36 h-36 flex items-center justify-center text-xs text-[#14121E]">
                Generating...
              </div>
            )}
          </div>
          <div className="space-y-1 text-center sm:text-left min-w-0">
            <div className="inline-flex items-center gap-1 rounded-md bg-[#D7FF40] px-2 py-0.5 text-[10px] font-black uppercase text-[#14121E]">
              <ContactRound className="w-3 h-3" />
              {card.agencyName}
            </div>
            <h3 className="font-display text-xl font-black text-white truncate">
              {card.fullName || 'Your Name'}
            </h3>
            <div className="text-xs font-semibold text-[#D7FF40]">{card.roleTitle}</div>
            {card.phone && <div className="text-xs font-mono text-[#E2E8F0] pt-1">{card.phone}</div>}
            {card.email && <div className="text-xs text-[#CBD5E1] break-all">{card.email}</div>}
            {card.upiId && <div className="text-[11px] font-mono text-[#D7FF40]">UPI: {card.upiId}</div>}
            <p className="text-[10px] text-[#94A3B8] pt-1">
              Scan with any phone camera to save contact instantly.
            </p>
          </div>
        </div>

        {/* Editable fields for reps */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            type="text"
            value={card.fullName}
            onChange={(e) => setCard({ ...card, fullName: e.target.value })}
            placeholder="Full Name"
            className="studio-input text-xs"
          />
          <input
            type="text"
            value={card.roleTitle}
            onChange={(e) => setCard({ ...card, roleTitle: e.target.value })}
            placeholder="Title / Role"
            className="studio-input text-xs"
          />
          <input
            type="tel"
            value={card.phone || ''}
            onChange={(e) => setCard({ ...card, phone: e.target.value })}
            placeholder="Phone (+91...)"
            className="studio-input text-xs"
          />
          <input
            type="email"
            value={card.email || ''}
            onChange={(e) => setCard({ ...card, email: e.target.value })}
            placeholder="Email"
            className="studio-input text-xs"
          />
          <input
            type="text"
            value={card.website || ''}
            onChange={(e) => setCard({ ...card, website: e.target.value })}
            placeholder="Website URL"
            className="studio-input text-xs"
          />
          <input
            type="text"
            value={card.upiId || ''}
            onChange={(e) => setCard({ ...card, upiId: e.target.value })}
            placeholder="UPI ID (optional)"
            className="studio-input text-xs font-mono"
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <button type="button" onClick={() => void handleCopyInfo()} className="studio-btn-outline px-3 py-2 text-xs">
            <Copy className="w-3.5 h-3.5" />
            {copied ? 'Copied!' : 'Copy Text'}
          </button>
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#25D366] px-3 py-2 text-xs font-extrabold text-[#14121E]"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            Share WhatsApp
          </a>
          <button
            type="button"
            onClick={handleDownloadVcf}
            className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-4 py-2 text-xs font-extrabold text-[#14121E] shadow-[2px_2px_0_#14121E]"
          >
            <Download className="w-3.5 h-3.5" />
            Download .vcf
          </button>
        </div>
      </div>
    </Modal>
  );
}
