import React, { useRef, useState } from 'react';
import { CheckCircle2, Download, FileSpreadsheet, Upload } from 'lucide-react';
import type { Client, Expense } from '../types/erp';
import {
  collectAuxiliaryOpsSnapshot,
  loadOpsStore,
  mapCsvToExpenses,
  mapCsvToFreelancers,
  mapCsvToGearItems,
  saveOpsStore,
  type FreelancerRecord,
  type StudioGearItem,
} from '../utils/agencyOpsSuite';
import { getTodayIsoLocal } from '../utils/recurringExpenses';
import { Modal } from './Modal';

type ImportTarget = 'expenses' | 'freelancers' | 'gear';

interface SmartCsvImporterModalProps {
  open: boolean;
  onClose: () => void;
  ownerId: string;
  clients: Client[];
  onImportExpenses: (expenses: Expense[]) => Promise<void>;
  onExportFullBackup?: () => void;
}

const SAMPLE_HEADERS: Record<ImportTarget, string> = {
  expenses: 'Vendor,Amount,Category,Date,Client,Notes\nStudio Props,2400,Production,2026-12-19,Acme Brand,Reel shoot props',
  freelancers: 'Name,Specialty,Phone,Rate,GST/PAN,UPI,Deliverables,Total Agreed,Total Paid\nKaran,Video Editor,9876543210,3500/reel,ABCDE1234F,karan@upi,3 Reels,10500,3500',
  gear: 'Name,Category,Serial,Assigned To,Status\nSony FX3,Camera,SN-FX3-01,Kabir,On Shoot',
};

export function SmartCsvImporterModal({
  open,
  onClose,
  ownerId,
  clients,
  onImportExpenses,
  onExportFullBackup,
}: SmartCsvImporterModalProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [target, setTarget] = useState<ImportTarget>('expenses');
  const [csvText, setCsvText] = useState('');
  const [dragging, setDragging] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleFileRead = (file: File) => {
    setError(null);
    setStatusMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result || ''));
    };
    reader.onerror = () => setError('Could not read the CSV file.');
    reader.readAsText(file);
  };

  const handleImport = async () => {
    setError(null);
    setStatusMsg(null);
    if (!csvText.trim()) {
      setError('Drop a CSV file or paste CSV rows first.');
      return;
    }
    setBusy(true);
    try {
      const todayIso = getTodayIsoLocal();
      if (target === 'expenses') {
        const mapped = mapCsvToExpenses(csvText, ownerId, todayIso, clients);
        if (mapped.length === 0) {
          setError('No valid expense rows found. Include at least Vendor and Amount columns.');
          return;
        }
        await onImportExpenses(mapped);
        setStatusMsg(`Imported ${mapped.length} expense record(s) into Finance!`);
      } else if (target === 'freelancers') {
        const mapped = mapCsvToFreelancers(csvText);
        if (mapped.length === 0) {
          setError('No valid freelancer rows found. Include at least Name.');
          return;
        }
        const existing = loadOpsStore<FreelancerRecord[]>('freelancers', ownerId, []);
        saveOpsStore('freelancers', ownerId, [...mapped, ...existing]);
        setStatusMsg(`Imported ${mapped.length} freelancer(s) into People → Freelancers!`);
      } else {
        const mapped = mapCsvToGearItems(csvText);
        if (mapped.length === 0) {
          setError('No valid gear rows found. Include at least Name.');
          return;
        }
        const existing = loadOpsStore<StudioGearItem[]>('gear_inventory', ownerId, []);
        saveOpsStore('gear_inventory', ownerId, [...mapped, ...existing]);
        setStatusMsg(`Imported ${mapped.length} gear item(s) to studio inventory!`);
      }
      setCsvText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadOpsSnapshot = () => {
    if (onExportFullBackup) {
      onExportFullBackup();
      return;
    }
    const payload = {
      exportedAt: new Date().toISOString(),
      ownerId,
      ops: collectAuxiliaryOpsSnapshot(ownerId),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `desi-muchads-ops-backup-${getTodayIsoLocal()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Modal open={open} onClose={onClose} title="Smart CSV Importer & Full Backup" maxWidthClass="max-w-xl">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[#14121E] bg-[#FFFBF4] p-3">
          <div className="text-xs font-bold text-[#14121E]">
            One-click full workspace archive (JSON)
          </div>
          <button
            type="button"
            onClick={handleDownloadOpsSnapshot}
            className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3 py-1.5 text-xs font-extrabold text-[#14121E]"
          >
            <Download className="w-3.5 h-3.5" />
            Download Backup
          </button>
        </div>

        <div className="space-y-2">
          <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#14121E]">
            Choose Import Destination
          </label>
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'expenses', label: 'Expenses' },
                { id: 'freelancers', label: 'Freelancers' },
                { id: 'gear', label: 'Gear Inventory' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setTarget(opt.id);
                  setStatusMsg(null);
                  setError(null);
                }}
                className={`rounded-xl border-2 border-[#14121E] px-3 py-1.5 text-xs font-extrabold ${
                  target === opt.id
                    ? 'bg-[var(--studio-accent)] text-[var(--studio-accent-fg)]'
                    : 'bg-white text-[#14121E]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Drag & Drop Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) handleFileRead(file);
          }}
          className={`rounded-2xl border-2 border-dashed p-5 text-center space-y-2 transition ${
            dragging ? 'border-[#6D3BFF] bg-[#F3E8FF]' : 'border-[#14121E]/35 bg-[#FFFBF4]'
          }`}
        >
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFileRead(file);
              e.target.value = '';
            }}
          />
          <FileSpreadsheet className="w-7 h-7 mx-auto text-[#14121E]" />
          <div className="text-xs font-extrabold text-[#14121E]">
            Drag &amp; drop a .csv file here, or paste rows below
          </div>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="studio-btn-outline px-3 py-1.5 text-xs"
            >
              <Upload className="w-3.5 h-3.5" />
              Browse CSV
            </button>
            <button
              type="button"
              onClick={() => setCsvText(SAMPLE_HEADERS[target])}
              className="text-[11px] font-extrabold text-[#6D28D9] underline"
            >
              Load sample format
            </button>
          </div>
        </div>

        <textarea
          rows={5}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          placeholder={SAMPLE_HEADERS[target]}
          className="studio-input text-xs font-mono"
        />

        {error && (
          <div className="rounded-xl border-2 border-[#9F1239] bg-[#FFE4E6] px-3 py-2 text-xs font-bold text-[#9F1239]">
            {error}
          </div>
        )}
        {statusMsg && (
          <div className="rounded-xl border-2 border-[#0F766E] bg-[#CCFBF1] px-3 py-2 text-xs font-bold text-[#0F766E] flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {statusMsg}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="studio-btn-outline px-4 py-2 text-xs">
            Close
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleImport()}
            className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-4 py-2 text-xs font-extrabold text-[#14121E] shadow-[2px_2px_0_#14121E] disabled:opacity-60"
          >
            <Upload className="w-3.5 h-3.5" />
            {busy ? 'Importing...' : `Import ${target}`}
          </button>
        </div>
      </div>
    </Modal>
  );
}
