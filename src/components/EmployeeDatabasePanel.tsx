import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Download,
  FileText,
  FileUp,
  Pencil,
  Phone,
  Plus,
  Search,
  Trophy,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  CurrencyCode,
  Department,
  EmployeePdfDocument,
  EmployeeProfile,
  EmployeeProfileStatus,
  LeadContact,
  SalesPerformanceRecord,
} from '../types/erp';
import { DEPARTMENTS, EMPLOYEE_PROFILE_STATUSES } from '../types/erp';
import {
  formatCurrency,
  generateSafeId,
  isValidEmailAddress,
  normalizeEmail,
  sanitizeText,
} from '../utils/erpCalculations';
import {
  buildSalesPerformanceLeaderboard,
  extractPdfTextPreviewAndHints,
  validateEmployeePdfUpload,
} from '../utils/employeeAndReminders';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import { Modal } from './Modal';

interface EmployeeDatabasePanelProps {
  ownerId: string;
  currency: CurrencyCode;
  employeeProfiles: EmployeeProfile[];
  salesPerformance: SalesPerformanceRecord[];
  leadContacts: LeadContact[];
  readOnly?: boolean;
  onCreateEmployeeProfile: (
    profile: EmployeeProfile,
    pdfDoc?: EmployeePdfDocument | null,
  ) => Promise<void>;
  onUpdateEmployeeProfile: (
    id: string,
    patch: Partial<EmployeeProfile>,
    pdfDoc?: EmployeePdfDocument | null,
  ) => Promise<void>;
  onDeleteEmployeeProfile: (id: string) => Promise<void>;
  onFetchEmployeePdf: (empId: string) => Promise<EmployeePdfDocument | null>;
  onCreateSalesPerformance: (rec: SalesPerformanceRecord) => Promise<void>;
  onUpdateSalesPerformance: (id: string, patch: Partial<SalesPerformanceRecord>) => Promise<void>;
  onDeleteSalesPerformance: (id: string) => Promise<void>;
  onNotify?: (msg: string) => void;
}

const STATUS_BADGE: Record<EmployeeProfileStatus, string> = {
  active: 'bg-[#CCFBF1] text-[#0F766E] border-[#14121E]',
  probation: 'bg-[#FEF3C7] text-[#92400E] border-[#14121E]',
  on_leave: 'bg-[#E0E7FF] text-[#3730A3] border-[#14121E]',
  inactive: 'bg-slate-200 text-slate-700 border-[#14121E]',
};

async function readPdfFilePayload(file: File): Promise<{
  dataUrl: string;
  hints: ReturnType<typeof extractPdfTextPreviewAndHints>;
}> {
  const buffer = await file.arrayBuffer();
  const hints = extractPdfTextPreviewAndHints(new Uint8Array(buffer));
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read PDF file.'));
    };
    reader.onerror = () => reject(new Error('Could not read PDF file.'));
    reader.readAsDataURL(file);
  });
  return { dataUrl, hints };
}

function triggerPdfDownload(fileName: string, dataUrl: string) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = fileName || 'employee-details.pdf';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function EmployeeDatabasePanel({
  ownerId,
  currency,
  employeeProfiles,
  salesPerformance,
  leadContacts,
  readOnly = false,
  onCreateEmployeeProfile,
  onUpdateEmployeeProfile,
  onDeleteEmployeeProfile,
  onFetchEmployeePdf,
  onCreateSalesPerformance,
  onUpdateSalesPerformance,
  onDeleteSalesPerformance,
  onNotify,
}: EmployeeDatabasePanelProps) {
  const [subView, setSubView] = useState<'profiles' | 'performance'>('profiles');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<EmployeeProfile | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadingPdfId, setLoadingPdfId] = useState<string | null>(null);

  // Employee Profile Form Fields
  const [empCode, setEmpCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [department, setDepartment] = useState<Department>('Account Mgmt');
  const [designation, setDesignation] = useState('');
  const [dob, setDob] = useState('');
  const [joinDate, setJoinDate] = useState('');
  const [address, setAddress] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [govtIdRef, setGovtIdRef] = useState('');
  const [monthlySalary, setMonthlySalary] = useState('');
  const [status, setStatus] = useState<EmployeeProfileStatus>('active');
  const [notes, setNotes] = useState('');
  const [pendingPdf, setPendingPdf] = useState<{
    fileName: string;
    sizeBytes: number;
    dataUrl: string;
    summaryText: string;
  } | null>(null);
  const [pdfUploadError, setPdfUploadError] = useState<string | null>(null);

  const quickPdfInputRef = useRef<HTMLInputElement | null>(null);
  const modalPdfInputRef = useRef<HTMLInputElement | null>(null);

  // Performance Update Modal State
  const [perfModalOpen, setPerfModalOpen] = useState(false);
  const [editingPerf, setEditingPerf] = useState<SalesPerformanceRecord | null>(null);
  const [pEmployeeId, setPEmployeeId] = useState('');
  const [pEmployeeName, setPEmployeeName] = useState('');
  const [pEmployeeCode, setPEmployeeCode] = useState('');
  const [pDept, setPDept] = useState<Department>('Account Mgmt');
  const [pCollected, setPCollected] = useState('0');
  const [pWorking, setPWorking] = useState('0');
  const [pCompleted, setPCompleted] = useState('0');
  const [pCalls, setPCalls] = useState('0');
  const [pFollowUps, setPFollowUps] = useState('0');
  const [pTarget, setPTarget] = useState('25');
  const [pPeriod, setPPeriod] = useState('Current Month');
  const [pNote, setPNote] = useState('');
  const [perfError, setPerfError] = useState<string | null>(null);

  const leaderboard = useMemo(
    () => buildSalesPerformanceLeaderboard(salesPerformance, leadContacts),
    [salesPerformance, leadContacts],
  );

  const filteredProfiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return employeeProfiles;
    return employeeProfiles.filter(
      (e) =>
        e.fullName.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q) ||
        e.employeeCode.toLowerCase().includes(q) ||
        e.department.toLowerCase().includes(q) ||
        e.designation.toLowerCase().includes(q) ||
        e.phone.toLowerCase().includes(q),
    );
  }, [employeeProfiles, search]);

  const resetProfileForm = () => {
    const nextNum = String(employeeProfiles.length + 1).padStart(3, '0');
    setEmpCode(`DM-${nextNum}`);
    setFullName('');
    setEmail('');
    setPhone('');
    setDepartment('Account Mgmt');
    setDesignation('');
    setDob('');
    setJoinDate(new Date().toISOString().slice(0, 10));
    setAddress('');
    setEmergencyContact('');
    setGovtIdRef('');
    setMonthlySalary('');
    setStatus('active');
    setNotes('');
    setPendingPdf(null);
    setPdfUploadError(null);
    setFormError(null);
  };

  const openCreateModal = () => {
    setEditingProfile(null);
    resetProfileForm();
    setModalOpen(true);
  };

  const openEditModal = (emp: EmployeeProfile) => {
    setEditingProfile(emp);
    setEmpCode(emp.employeeCode);
    setFullName(emp.fullName);
    setEmail(emp.email);
    setPhone(emp.phone);
    setDepartment(emp.department);
    setDesignation(emp.designation);
    setDob(emp.dateOfBirth);
    setJoinDate(emp.joinDate);
    setAddress(emp.address);
    setEmergencyContact(emp.emergencyContact);
    setGovtIdRef(emp.govtIdRef);
    setMonthlySalary(emp.monthlySalary > 0 ? String(emp.monthlySalary) : '');
    setStatus(emp.status);
    setNotes(emp.notes);
    setPendingPdf(null);
    setPdfUploadError(null);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSelectPdfForForm = async (
    file: File | undefined,
    openFormAfter = false,
  ) => {
    if (!file) return;
    setPdfUploadError(null);
    const check = validateEmployeePdfUpload(file.name, file.type, file.size);
    if (!check.valid) {
      setPdfUploadError(check.error ?? 'Invalid PDF file.');
      if (openFormAfter) {
        onNotify?.(check.error ?? 'Invalid PDF file.');
      }
      return;
    }
    try {
      const { dataUrl, hints } = await readPdfFilePayload(file);
      if (openFormAfter) {
        setEditingProfile(null);
        resetProfileForm();
        const fallbackName = file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
        setFullName(hints.detectedName || fallbackName);
        if (hints.detectedEmail) setEmail(hints.detectedEmail);
        if (hints.detectedPhone) setPhone(hints.detectedPhone);
        setPendingPdf({
          fileName: sanitizeText(file.name, 180),
          sizeBytes: file.size,
          dataUrl,
          summaryText: hints.summaryText,
        });
        setModalOpen(true);
      } else {
        setPendingPdf({
          fileName: sanitizeText(file.name, 180),
          sizeBytes: file.size,
          dataUrl,
          summaryText: hints.summaryText,
        });
        if (!fullName.trim() && hints.detectedName) setFullName(hints.detectedName);
        if (!email.trim() && hints.detectedEmail) setEmail(hints.detectedEmail);
        if (!phone.trim() && hints.detectedPhone) setPhone(hints.detectedPhone);
      }
    } catch {
      setPdfUploadError('Could not read the selected PDF file. Try another PDF.');
    }
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanName = sanitizeText(fullName, 120);
    const cleanEmail = normalizeEmail(email);

    if (!cleanName) {
      setFormError('Enter the employee full name.');
      return;
    }
    if (!isValidEmailAddress(cleanEmail)) {
      setFormError(
        'Enter the employee login email so they can view ONLY their own personal details.',
      );
      return;
    }

    const salaryNum = Math.max(0, Number(monthlySalary) || 0);
    const nowIso = new Date().toISOString().slice(0, 19);

    setSaving(true);
    try {
      const empId = editingProfile?.id ?? generateSafeId('emp');
      const pdfDoc: EmployeePdfDocument | null = pendingPdf
        ? {
            id: empId,
            ownerId,
            employeeEmail: cleanEmail,
            fileName: pendingPdf.fileName,
            mimeType: 'application/pdf',
            sizeBytes: pendingPdf.sizeBytes,
            pdfDataUrl: pendingPdf.dataUrl,
            uploadedAt: nowIso,
          }
        : null;

      if (editingProfile) {
        await onUpdateEmployeeProfile(
          editingProfile.id,
          {
            employeeCode: sanitizeText(empCode, 40),
            fullName: cleanName,
            email: cleanEmail,
            phone: sanitizeText(phone, 40),
            department,
            designation: sanitizeText(designation, 100),
            dateOfBirth: sanitizeText(dob, 20),
            joinDate: sanitizeText(joinDate, 20),
            address: sanitizeText(address, 300),
            emergencyContact: sanitizeText(emergencyContact, 160),
            govtIdRef: sanitizeText(govtIdRef, 80),
            monthlySalary: salaryNum,
            status,
            pdfFileName: pendingPdf ? pendingPdf.fileName : editingProfile.pdfFileName,
            pdfUploadedAt: pendingPdf ? nowIso : editingProfile.pdfUploadedAt,
            pdfSizeBytes: pendingPdf ? pendingPdf.sizeBytes : editingProfile.pdfSizeBytes,
            pdfSummaryText: pendingPdf
              ? pendingPdf.summaryText.slice(0, 1500)
              : editingProfile.pdfSummaryText,
            notes: sanitizeText(notes, 1000),
          },
          pdfDoc,
        );
      } else {
        const record: EmployeeProfile = {
          id: empId,
          ownerId,
          employeeCode: sanitizeText(empCode, 40),
          fullName: cleanName,
          email: cleanEmail,
          phone: sanitizeText(phone, 40),
          department,
          designation: sanitizeText(designation, 100),
          dateOfBirth: sanitizeText(dob, 20),
          joinDate: sanitizeText(joinDate, 20),
          address: sanitizeText(address, 300),
          emergencyContact: sanitizeText(emergencyContact, 160),
          govtIdRef: sanitizeText(govtIdRef, 80),
          monthlySalary: salaryNum,
          status,
          pdfFileName: pendingPdf ? pendingPdf.fileName : '',
          pdfUploadedAt: pendingPdf ? nowIso : '',
          pdfSizeBytes: pendingPdf ? pendingPdf.sizeBytes : 0,
          pdfSummaryText: pendingPdf ? pendingPdf.summaryText.slice(0, 1500) : '',
          notes: sanitizeText(notes, 1000),
        };
        await onCreateEmployeeProfile(record, pdfDoc);
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPdf = async (emp: EmployeeProfile) => {
    setLoadingPdfId(emp.id);
    try {
      const pdfDoc = await onFetchEmployeePdf(emp.id);
      if (!pdfDoc || !pdfDoc.pdfDataUrl) {
        onNotify?.('PDF file is not available yet. Upload a PDF for this employee.');
        return;
      }
      triggerPdfDownload(pdfDoc.fileName || emp.pdfFileName, pdfDoc.pdfDataUrl);
      onNotify?.(`Downloaded ${pdfDoc.fileName}.`);
    } finally {
      setLoadingPdfId(null);
    }
  };

  const openCreatePerfModal = (emp?: EmployeeProfile) => {
    setEditingPerf(null);
    setPEmployeeId(emp?.id ?? '');
    setPEmployeeName(emp?.fullName ?? '');
    setPEmployeeCode(emp?.employeeCode ?? '');
    setPDept(emp?.department ?? 'Account Mgmt');
    setPCollected('0');
    setPWorking('0');
    setPCompleted('0');
    setPCalls('0');
    setPFollowUps('0');
    setPTarget('25');
    setPPeriod('Current Month');
    setPNote('');
    setPerfError(null);
    setPerfModalOpen(true);
  };

  const openEditPerfModal = (rec: SalesPerformanceRecord) => {
    setEditingPerf(rec);
    setPEmployeeId(rec.employeeId);
    setPEmployeeName(rec.employeeName);
    setPEmployeeCode(rec.employeeCode);
    setPDept(rec.department);
    setPCollected(String(rec.leadsCollected));
    setPWorking(String(rec.leadsWorking));
    setPCompleted(String(rec.leadsCompleted));
    setPCalls(String(rec.callsMade));
    setPFollowUps(String(rec.followUpsDone));
    setPTarget(String(rec.targetLeads));
    setPPeriod(rec.periodLabel);
    setPNote(rec.updatedNote);
    setPerfError(null);
    setPerfModalOpen(true);
  };

  const handleSavePerformance = async (e: React.FormEvent) => {
    e.preventDefault();
    setPerfError(null);
    const cleanName = sanitizeText(pEmployeeName, 120);
    if (!cleanName) {
      setPerfError('Select or enter the employee name.');
      return;
    }

    const payload = {
      employeeId: sanitizeText(pEmployeeId, 128),
      employeeName: cleanName,
      employeeCode: sanitizeText(pEmployeeCode, 40),
      department: pDept,
      leadsCollected: Math.max(0, Math.round(Number(pCollected) || 0)),
      leadsWorking: Math.max(0, Math.round(Number(pWorking) || 0)),
      leadsCompleted: Math.max(0, Math.round(Number(pCompleted) || 0)),
      callsMade: Math.max(0, Math.round(Number(pCalls) || 0)),
      followUpsDone: Math.max(0, Math.round(Number(pFollowUps) || 0)),
      targetLeads: Math.max(0, Math.round(Number(pTarget) || 0)),
      periodLabel: sanitizeText(pPeriod, 40) || 'Current Month',
      updatedNote: sanitizeText(pNote, 400),
    };

    if (editingPerf) {
      await onUpdateSalesPerformance(editingPerf.id, payload);
    } else {
      await onCreateSalesPerformance({
        id: generateSafeId('spf'),
        ownerId,
        ...payload,
      });
    }
    setPerfModalOpen(false);
  };

  return (
    <div className="space-y-5">
      {/* Sub-Navigation & Quick PDF Upload */}
      <div className="studio-card p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#6D28D9]">
              <Users className="w-3.5 h-3.5" />
              Admin-Managed Employee Database &amp; Sales Performance
            </div>
            <h2 className="font-display text-xl font-extrabold text-[#14121E]">
              Private Employee Profiles, PDF Dossiers &amp; Live Competition Metrics
            </h2>
            <p className="text-xs text-[#5B586B] mt-0.5">
              Employees can ONLY view their own personal details &amp; PDF (matched by login email) plus the shared Sales Performance Data competition leaderboard.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] p-1">
              <button
                type="button"
                onClick={() => setSubView('profiles')}
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition ${
                  subView === 'profiles'
                    ? 'bg-[#14121E] text-[#D7FF40]'
                    : 'text-[#14121E] hover:bg-white'
                }`}
              >
                Employee Database ({employeeProfiles.length})
              </button>
              <button
                type="button"
                onClick={() => setSubView('performance')}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-extrabold transition ${
                  subView === 'performance'
                    ? 'bg-[#14121E] text-[#D7FF40]'
                    : 'text-[#14121E] hover:bg-white'
                }`}
              >
                <Trophy className="w-3.5 h-3.5" />
                Sales Performance ({salesPerformance.length})
              </button>
            </div>
          </div>
        </div>

        {/* Direct PDF Upload Banner for Admin */}
        {subView === 'profiles' && (
          readOnly ? (
            <div className="rounded-xl border-2 border-[#14121E] bg-[#FEF3C7] px-4 py-3 text-xs font-bold text-[#92400E]">
              Read-only view — only the Workspace Owner can add, edit, or delete private employee dossiers or sales performance targets.
            </div>
          ) : (
            <div className="rounded-2xl border-2 border-dashed border-[#14121E] bg-[#FFFDF8] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="h-10 w-10 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] flex items-center justify-center shrink-0">
                  <FileUp className="w-5 h-5 text-[#14121E]" />
                </div>
                <div>
                  <div className="font-display text-sm font-extrabold text-[#14121E]">
                    Store Employee Details Directly from a PDF File
                  </div>
                  <p className="text-xs text-[#5B586B] mt-0.5">
                    Upload any employee resume, KYC, or joining form PDF (up to 650 KB). Auto-detects name, email &amp; phone hints and attaches the PDF securely to their private record.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <input
                  ref={quickPdfInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  aria-label="Upload employee details PDF directly"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    void handleSelectPdfForForm(file, true);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => quickPdfInputRef.current?.click()}
                  className="studio-btn-pop px-3.5 py-2 text-xs"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload PDF to Add Employee
                </button>
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="studio-btn-primary px-3.5 py-2 text-xs"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Add Manually
                </button>
              </div>
            </div>
          )
        )}
      </div>

      {subView === 'profiles' ? (
        <div className="space-y-4">
          {/* Search Bar */}
          {employeeProfiles.length > 0 && (
            <div className="relative max-w-md">
              <Search className="w-3.5 h-3.5 text-[#5B586B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search employees by name, code, email, phone, or department..."
                aria-label="Search employee database"
                className="studio-input !pl-9 !py-2 text-xs"
              />
            </div>
          )}

          {filteredProfiles.length === 0 ? (
            <div className="studio-card p-8 text-center space-y-3">
              <div className="mx-auto h-12 w-12 rounded-2xl border-2 border-[#14121E] bg-[#EDE9FE] flex items-center justify-center">
                <Users className="w-6 h-6 text-[#6D28D9]" />
              </div>
              <div>
                <p className="font-display text-base font-extrabold text-[#14121E]">
                  {employeeProfiles.length === 0
                    ? 'No employee dossiers stored yet'
                    : 'No employees match your search'}
                </p>
                <p className="text-xs text-[#5B586B] mt-1 max-w-md mx-auto">
                  Upload an employee PDF file above or add an employee manually. Each employee sees only their own details when logged in with their email.
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredProfiles.map((emp) => (
                <div
                  key={emp.id}
                  className="studio-card p-4 bg-white flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-base font-extrabold text-[#14121E]">
                            {emp.fullName}
                          </span>
                          {emp.employeeCode && (
                            <span className="rounded border border-[#14121E] bg-[#F5F2EB] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#14121E]">
                              {emp.employeeCode}
                            </span>
                          )}
                          <span
                            className={`rounded border px-2 py-0.5 text-[10px] font-extrabold uppercase ${STATUS_BADGE[emp.status]}`}
                          >
                            {emp.status.replace('_', ' ')}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-[#6D28D9] mt-0.5">
                          {emp.designation || 'Team Member'} · {emp.department}
                        </div>
                        <div className="text-xs font-mono text-[#5B586B] truncate">
                          {emp.email}
                        </div>
                      </div>

                      {!readOnly && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditModal(emp)}
                            aria-label={`Edit employee ${emp.fullName}`}
                            className="rounded-lg border-2 border-[#14121E] bg-[#F5F2EB] p-1.5 text-[#14121E] hover:bg-[#D7FF40] transition"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <ConfirmDeleteButton
                            ariaLabel={`Delete employee dossier ${emp.fullName}`}
                            onConfirm={() => onDeleteEmployeeProfile(emp.id)}
                            size="xs"
                          />
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#14121E]/15 bg-[#FAF8F2] p-2.5 text-xs">
                      <div>
                        <span className="text-[10px] font-extrabold uppercase text-[#5B586B] block">
                          Phone
                        </span>
                        <span className="font-mono font-bold text-[#14121E]">
                          {emp.phone || '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] font-extrabold uppercase text-[#5B586B] block">
                          Monthly CTC / Salary
                        </span>
                        <span className="font-mono font-bold text-[#0F766E]">
                          {emp.monthlySalary > 0
                            ? formatCurrency(emp.monthlySalary, currency)
                            : '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] font-extrabold uppercase text-[#5B586B] block">
                          Joined / DOB
                        </span>
                        <span className="font-mono text-[11px] text-[#14121E]">
                          {emp.joinDate || '—'} {emp.dateOfBirth ? `· DOB ${emp.dateOfBirth}` : ''}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] font-extrabold uppercase text-[#5B586B] block">
                          Govt ID / Emergency
                        </span>
                        <span className="text-[11px] text-[#14121E] truncate block">
                          {emp.govtIdRef || emp.emergencyContact || '—'}
                        </span>
                      </div>
                    </div>

                    {emp.address && (
                      <div className="text-[11px] text-[#5B586B]">
                        <strong className="text-[#14121E]">Address:</strong> {emp.address}
                      </div>
                    )}

                    {/* Stored PDF File Pill */}
                    {emp.pdfFileName ? (
                      <div className="rounded-xl border-2 border-[#14121E] bg-[#EEF2FF] px-3 py-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-[#4F46E5] shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-[#14121E] truncate">
                              {emp.pdfFileName}
                            </div>
                            <div className="text-[10px] text-[#5B586B]">
                              {Math.max(1, Math.round(emp.pdfSizeBytes / 1024))} KB PDF attached
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={loadingPdfId === emp.id}
                          onClick={() => void handleDownloadPdf(emp)}
                          className="rounded-lg border-2 border-[#14121E] bg-white px-2.5 py-1 text-[11px] font-extrabold text-[#14121E] hover:bg-[#D7FF40] transition inline-flex items-center gap-1 shrink-0"
                        >
                          <Download className="w-3 h-3" />
                          {loadingPdfId === emp.id ? 'Loading...' : 'Download PDF'}
                        </button>
                      </div>
                    ) : (
                      <div className="text-[11px] text-[#5B586B] italic">
                        No PDF attached yet — click Edit to upload a PDF file.
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-[#14121E]/15 flex flex-wrap items-center justify-between gap-2">
                    {emp.phone ? (
                      <a
                        href={`tel:${emp.phone.replace(/[^0-9+]/g, '')}`}
                        className="inline-flex items-center gap-1 text-xs font-extrabold text-[#0F766E] hover:underline"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        Call Employee
                      </a>
                    ) : (
                      <span />
                    )}
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => openCreatePerfModal(emp)}
                        className="rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-2.5 py-1 text-[11px] font-extrabold text-[#14121E] hover:brightness-95 transition inline-flex items-center gap-1"
                      >
                        <Award className="w-3 h-3" />
                        Update Sales Performance
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* ADMIN SALES PERFORMANCE UPDATES TAB */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-[#5B586B]">
              Totals combine Admin-entered performance updates + live Lead Datasheet attributions. Visible to every employee as the Sales Performance Data competition.
            </div>
            {!readOnly && (
              <button
                type="button"
                onClick={() => openCreatePerfModal()}
                className="studio-btn-primary px-3.5 py-2 text-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Performance Update
              </button>
            )}
          </div>

          {/* Live Leaderboard KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="studio-card-sm p-3.5">
              <div className="text-[10px] font-extrabold uppercase text-[#5B586B]">
                Total Leads Collected
              </div>
              <div className="font-display text-2xl font-extrabold text-[#14121E] mt-1 tabular-nums">
                {leaderboard.totalCollected}
              </div>
            </div>
            <div className="studio-card-sm p-3.5">
              <div className="text-[10px] font-extrabold uppercase text-[#5B586B]">
                Currently Working On
              </div>
              <div className="font-display text-2xl font-extrabold text-[#7C3AED] mt-1 tabular-nums">
                {leaderboard.totalWorking}
              </div>
            </div>
            <div className="studio-card-sm p-3.5 bg-[#D7FF40]">
              <div className="text-[10px] font-extrabold uppercase text-[#14121E]">
                Leads Completed / Won
              </div>
              <div className="font-display text-2xl font-extrabold text-[#14121E] mt-1 tabular-nums">
                {leaderboard.totalCompleted}
              </div>
            </div>
            <div className="studio-card-sm p-3.5">
              <div className="text-[10px] font-extrabold uppercase text-[#5B586B]">
                Current #1 Leader
              </div>
              <div className="font-display text-lg font-extrabold text-[#0F766E] mt-1 truncate">
                {leaderboard.topPerformerName || '—'}
              </div>
            </div>
          </div>

          <div className="studio-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b-2 border-[#14121E] bg-[#F5F2EB] text-[11px] font-extrabold uppercase tracking-wider text-[#14121E]">
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-3 text-right">Collected</th>
                    <th className="py-3 px-3 text-right">Working On</th>
                    <th className="py-3 px-3 text-right">Completed</th>
                    <th className="py-3 px-3 text-right">Calls</th>
                    <th className="py-3 px-3 text-right">Target</th>
                    <th className="py-3 px-3">Period / Note</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#14121E]/15 text-xs bg-white">
                  {salesPerformance.map((rec) => (
                    <tr key={rec.id} className="hover:bg-[#FFFBF4]">
                      <td className="py-3 px-4">
                        <div className="font-display font-extrabold text-[#14121E]">
                          {rec.employeeName}
                        </div>
                        <div className="text-[11px] text-[#5B586B]">
                          {rec.employeeCode ? `${rec.employeeCode} · ` : ''}
                          {rec.department}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-extrabold text-[#14121E] tabular-nums">
                        {rec.leadsCollected}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-[#7C3AED] tabular-nums">
                        {rec.leadsWorking}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-extrabold text-[#0F766E] tabular-nums">
                        {rec.leadsCompleted}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-[#14121E] tabular-nums">
                        {rec.callsMade}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-[#5B586B] tabular-nums">
                        {rec.targetLeads}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-[#14121E]">{rec.periodLabel}</div>
                        {rec.updatedNote && (
                          <div className="text-[11px] text-[#5B586B] truncate max-w-[200px]">
                            {rec.updatedNote}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {!readOnly ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditPerfModal(rec)}
                              aria-label={`Edit performance for ${rec.employeeName}`}
                              className="rounded-lg border border-[#14121E] bg-[#F5F2EB] p-1.5 hover:bg-[#D7FF40]"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <ConfirmDeleteButton
                              ariaLabel={`Delete performance record for ${rec.employeeName}`}
                              onConfirm={() => onDeleteSalesPerformance(rec.id)}
                              size="xs"
                            />
                          </div>
                        ) : (
                          <span className="text-[11px] font-bold text-[#5B586B]">View only</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {salesPerformance.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-xs text-[#5B586B]">
                        No manual Admin performance records yet. Add one above — live Lead Datasheet rows also feed the team competition automatically!
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Employee Profile + PDF Upload Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingProfile
            ? `Edit Employee · ${editingProfile.fullName}`
            : 'Add Employee to Private Database'
        }
      >
        <form onSubmit={(e) => void handleSaveEmployee(e)} className="space-y-4" noValidate>
          {formError && (
            <div
              role="alert"
              className="rounded-xl border-2 border-[#E11D48] bg-[#FFE4E6] p-3 text-xs font-bold text-[#9F1239] flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {formError}
            </div>
          )}

          {/* Direct PDF Attachment inside Modal */}
          <div className="rounded-xl border-2 border-dashed border-[#14121E] bg-[#FAF8F2] p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#14121E]">
                <FileText className="w-4 h-4 text-[#6D28D9]" />
                <span>Employee Details PDF (Optional, max 650 KB)</span>
              </div>
              <input
                ref={modalPdfInputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                aria-label="Attach PDF to employee profile"
                onChange={(e) => {
                  void handleSelectPdfForForm(e.target.files?.[0], false);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => modalPdfInputRef.current?.click()}
                className="rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-3 py-1 text-[11px] font-extrabold text-[#14121E]"
              >
                <Upload className="w-3 h-3 inline mr-1" />
                {pendingPdf || editingProfile?.pdfFileName ? 'Replace PDF' : 'Choose PDF File'}
              </button>
            </div>
            {pdfUploadError && (
              <p className="text-[11px] font-bold text-[#E11D48]">{pdfUploadError}</p>
            )}
            {pendingPdf ? (
              <div className="flex items-center gap-2 text-[11px] font-bold text-[#0F766E]">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Ready to store: {pendingPdf.fileName} ({Math.max(1, Math.round(pendingPdf.sizeBytes / 1024))} KB)
                </span>
              </div>
            ) : editingProfile?.pdfFileName ? (
              <div className="text-[11px] text-[#5B586B]">
                Current stored PDF: <strong>{editingProfile.pdfFileName}</strong>
              </div>
            ) : null}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Full Name *</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g., Aarav Sharma"
                className="studio-input text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Employee Login Email * (Self-View Match)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="aarav@desimuchads.com"
                className="studio-input text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Employee Code</label>
              <input
                type="text"
                value={empCode}
                onChange={(e) => setEmpCode(e.target.value)}
                placeholder="DM-001"
                className="studio-input text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Phone Number</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="studio-input text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Department</label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value as Department)}
                className="studio-input text-xs"
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Designation</label>
              <input
                type="text"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                placeholder="Sales Executive / Strategist"
                className="studio-input text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Date of Birth</label>
              <input
                type="date"
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                className="studio-input text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Joining Date</label>
              <input
                type="date"
                value={joinDate}
                onChange={(e) => setJoinDate(e.target.value)}
                className="studio-input text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Monthly Salary ({currency})
              </label>
              <input
                type="number"
                min="0"
                value={monthlySalary}
                onChange={(e) => setMonthlySalary(e.target.value)}
                placeholder="45000"
                className="studio-input text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as EmployeeProfileStatus)}
                className="studio-input text-xs"
              >
                {EMPLOYEE_PROFILE_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Govt ID Ref (PAN / Aadhaar Last 4)
              </label>
              <input
                type="text"
                value={govtIdRef}
                onChange={(e) => setGovtIdRef(e.target.value)}
                placeholder="PAN-XXXX1234"
                className="studio-input text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Emergency Contact
              </label>
              <input
                type="text"
                value={emergencyContact}
                onChange={(e) => setEmergencyContact(e.target.value)}
                placeholder="Parent / Spouse + Phone"
                className="studio-input text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Residential Address
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Full address..."
                className="studio-input text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Admin Notes / HR Remarks
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Onboarding notes, bank details ref, or probation review..."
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
              {saving ? 'Saving...' : editingProfile ? 'Save Employee' : 'Add Employee'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Create / Edit Sales Performance Record Modal */}
      <Modal
        open={perfModalOpen}
        onClose={() => setPerfModalOpen(false)}
        title={
          editingPerf
            ? `Update Sales Performance · ${editingPerf.employeeName}`
            : 'Log Sales Performance Update'
        }
      >
        <form onSubmit={(e) => void handleSavePerformance(e)} className="space-y-4" noValidate>
          {perfError && (
            <div
              role="alert"
              className="rounded-xl border-2 border-[#E11D48] bg-[#FFE4E6] p-3 text-xs font-bold text-[#9F1239]"
            >
              {perfError}
            </div>
          )}

          {employeeProfiles.length > 0 && !editingPerf && (
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Pick from Employee Database (Optional)
              </label>
              <select
                value={pEmployeeId}
                onChange={(e) => {
                  const emp = employeeProfiles.find((x) => x.id === e.target.value);
                  setPEmployeeId(e.target.value);
                  if (emp) {
                    setPEmployeeName(emp.fullName);
                    setPEmployeeCode(emp.employeeCode);
                    setPDept(emp.department);
                  }
                }}
                className="studio-input text-xs"
              >
                <option value="">-- Select Employee or type name below --</option>
                {employeeProfiles.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.fullName} ({e.employeeCode || e.department})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Employee Name *
              </label>
              <input
                type="text"
                value={pEmployeeName}
                onChange={(e) => setPEmployeeName(e.target.value)}
                placeholder="e.g., Aarav Sharma"
                className="studio-input text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Department</label>
              <select
                value={pDept}
                onChange={(e) => setPDept(e.target.value as Department)}
                className="studio-input text-xs"
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Leads Collected
              </label>
              <input
                type="number"
                min="0"
                value={pCollected}
                onChange={(e) => setPCollected(e.target.value)}
                className="studio-input text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Leads Working On
              </label>
              <input
                type="number"
                min="0"
                value={pWorking}
                onChange={(e) => setPWorking(e.target.value)}
                className="studio-input text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Leads Completed / Won
              </label>
              <input
                type="number"
                min="0"
                value={pCompleted}
                onChange={(e) => setPCompleted(e.target.value)}
                className="studio-input text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Calls Made</label>
              <input
                type="number"
                min="0"
                value={pCalls}
                onChange={(e) => setPCalls(e.target.value)}
                className="studio-input text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Follow-Ups Done
              </label>
              <input
                type="number"
                min="0"
                value={pFollowUps}
                onChange={(e) => setPFollowUps(e.target.value)}
                className="studio-input text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Target Leads
              </label>
              <input
                type="number"
                min="0"
                value={pTarget}
                onChange={(e) => setPTarget(e.target.value)}
                className="studio-input text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Period Label</label>
              <input
                type="text"
                value={pPeriod}
                onChange={(e) => setPPeriod(e.target.value)}
                placeholder="e.g., Dec 2026"
                className="studio-input text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Performance Remark
              </label>
              <input
                type="text"
                value={pNote}
                onChange={(e) => setPNote(e.target.value)}
                placeholder="Top closer this week"
                className="studio-input text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPerfModalOpen(false)}
              className="studio-btn-outline px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button type="submit" className="studio-btn-primary px-5 py-2 text-xs">
              {editingPerf ? 'Save Update' : 'Publish to Leaderboard'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
