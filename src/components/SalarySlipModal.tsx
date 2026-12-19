import React from 'react';
import { Printer } from 'lucide-react';
import type { CurrencyCode, EmployeeProfile } from '../types/erp';
import { formatCurrency } from '../utils/erpCalculations';
import type { EmployeeAttendanceMonthSummary, EmployeePayslipEstimate } from '../utils/hrEmployeeUtils';
import { Modal } from './Modal';

interface SalarySlipModalProps {
  open: boolean;
  onClose: () => void;
  agencyName?: string;
  currency: CurrencyCode;
  employeeName: string;
  employeeProfile: EmployeeProfile | null;
  attendanceSummary: EmployeeAttendanceMonthSummary;
  payslipEstimate: EmployeePayslipEstimate;
  monthLabel: string;
}

export function SalarySlipModal({
  open,
  onClose,
  agencyName = 'Desi Muchads',
  currency,
  employeeName,
  employeeProfile,
  attendanceSummary,
  payslipEstimate,
  monthLabel,
}: SalarySlipModalProps) {
  return (
    <Modal open={open} onClose={onClose} title={`Salary Slip · ${monthLabel}`}>
      <div className="space-y-4">
        <div
          id="printable-salary-slip"
          className="rounded-2xl border-2 border-[#14121E] bg-white p-5 space-y-4 text-[#14121E]"
        >
          {/* Slip Header */}
          <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b-2 border-[#14121E]">
            <div>
              <div className="font-display text-lg font-extrabold">{agencyName}</div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#5B586B]">
                Monthly Salary Slip (Estimate)
              </div>
            </div>
            <div className="text-right">
              <div className="font-mono text-xs font-extrabold text-[#6D28D9]">{monthLabel}</div>
              <div className="text-[11px] text-[#5B586B]">
                Generated {new Date().toLocaleDateString()}
              </div>
            </div>
          </div>

          {/* Employee Metadata */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <div className="text-[10px] font-extrabold uppercase text-[#5B586B]">Employee</div>
              <div className="font-bold mt-0.5">{employeeProfile?.fullName || employeeName}</div>
            </div>
            <div>
              <div className="text-[10px] font-extrabold uppercase text-[#5B586B]">Code</div>
              <div className="font-mono font-bold mt-0.5">
                {employeeProfile?.employeeCode || '—'}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-extrabold uppercase text-[#5B586B]">Department</div>
              <div className="font-bold mt-0.5">{employeeProfile?.department || 'Team'}</div>
            </div>
            <div>
              <div className="text-[10px] font-extrabold uppercase text-[#5B586B]">Designation</div>
              <div className="font-bold mt-0.5">
                {employeeProfile?.designation || 'Team Member'}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-extrabold uppercase text-[#5B586B]">Days Worked</div>
              <div className="font-mono font-bold mt-0.5">
                {attendanceSummary.daysWorked} day{attendanceSummary.daysWorked === 1 ? '' : 's'} ({attendanceSummary.totalHours}h)
              </div>
            </div>
            <div>
              <div className="text-[10px] font-extrabold uppercase text-[#5B586B]">Approved Leaves</div>
              <div className="font-mono font-bold mt-0.5">
                {payslipEstimate.approvedLeaveDays}d ({payslipEstimate.unpaidLeaveDays}d unpaid)
              </div>
            </div>
          </div>

          {/* Earnings & Deductions Table */}
          <div className="rounded-xl border-2 border-[#14121E]/20 overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-[#F5F2EB] text-[10px] uppercase font-extrabold text-[#5B586B]">
                <tr>
                  <th className="py-2 px-3 text-left">Description</th>
                  <th className="py-2 px-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#14121E]/10 font-mono">
                <tr>
                  <td className="py-2.5 px-3 font-sans font-semibold">Base Monthly Salary</td>
                  <td className="py-2.5 px-3 text-right font-bold">
                    {formatCurrency(payslipEstimate.monthlySalary, currency)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-sans font-semibold text-[#9F1239]">
                    Unpaid Over-Quota Leave Deduction ({payslipEstimate.unpaidLeaveDays} day{payslipEstimate.unpaidLeaveDays === 1 ? '' : 's'})
                  </td>
                  <td className="py-2.5 px-3 text-right font-bold text-[#9F1239]">
                    -{formatCurrency(payslipEstimate.leaveDeduction, currency)}
                  </td>
                </tr>
                <tr className="bg-[#D7FF40]/60">
                  <td className="py-3 px-3 font-sans font-extrabold text-sm">
                    Estimated Net Payable
                  </td>
                  <td className="py-3 px-3 text-right font-extrabold text-sm">
                    {formatCurrency(payslipEstimate.estimatedNetPay, currency)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Sign-off Footer */}
          <div className="pt-4 grid grid-cols-2 gap-6 text-[10px] font-bold uppercase text-[#5B586B]">
            <div className="border-t border-[#14121E]/30 pt-1.5">Employee Signature</div>
            <div className="border-t border-[#14121E]/30 pt-1.5 text-right">
              Authorized Signatory ({agencyName})
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 no-print">
          <button
            type="button"
            onClick={onClose}
            className="studio-btn-outline px-4 py-2 text-xs"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="studio-btn-primary px-4 py-2 text-xs"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / Save PDF
          </button>
        </div>
      </div>
    </Modal>
  );
}
