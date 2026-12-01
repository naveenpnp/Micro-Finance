import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Download,
  FileText,
  History,
  MapPin,
  Phone,
  Plus,
} from 'lucide-react';
import type {
  ComputedInstallment,
  Customer,
  LedgerDatabaseState,
  Loan,
  NotebookLedgerRow,
} from '../types/ledger';
import {
  buildNotebookLedgerRows,
  computeLoanSummary,
  formatDisplayDate,
  formatLongDate,
  formatRupees,
  getTodayISO,
  WEEKDAY_LABELS,
} from '../engine/calculations';
import { exportCustomerLedgerCSV, exportCustomerLedgerPDF } from '../services/exporter';

interface CustomerLedgerViewProps {
  state: LedgerDatabaseState;
  customerId: string;
  onBack: () => void;
  onSelectInstallment: (payload: {
    customer: Customer;
    loan: Loan;
    computed: ComputedInstallment;
  }) => void;
}

export const CustomerLedgerView: React.FC<CustomerLedgerViewProps> = ({
  state,
  customerId,
  onBack,
  onSelectInstallment,
}) => {
  const todayStr = getTodayISO();
  const [viewTab, setViewTab] = useState<'BOOK' | 'SUMMARY'>('BOOK');
  const [selectedSectionIdx, setSelectedSectionIdx] = useState<'ALL' | number>('ALL');

  const customer = state.customers.find((c) => c.id === customerId);
  const loan = state.loans.find((l) => l.customerId === customerId);
  const route = loan?.routeId ? state.routes.find((r) => r.id === loan.routeId) : undefined;

  const summary = useMemo(() => {
    if (!customer || !loan) return null;
    return computeLoanSummary(loan, state.installments, state.payments, customer, todayStr);
  }, [customer, loan, state.installments, state.payments, todayStr]);

  const notebook = useMemo(() => {
    if (!summary) return null;
    return buildNotebookLedgerRows(summary);
  }, [summary]);

  const customerPayments = useMemo(
    () =>
      state.payments
        .filter((p) => p.customerId === customerId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [state.payments, customerId]
  );

  if (!customer || !loan || !summary || !notebook) {
    return (
      <div className="p-8 text-center">
        <p className="text-[#C8BFA8]">Customer ledger not found.</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-4 min-h-[44px] rounded-xl btn-gold-metallic px-5 text-sm font-bold"
        >
          Back
        </button>
      </div>
    );
  }

  const nextUnpaidInstallment =
    summary.installments.find((ci) => ci.status !== 'PAID') ?? summary.installments[0];

  const handleRowTap = (row: NotebookLedgerRow) => {
    if (!row.installmentId) return;
    const comp = summary.installments.find((ci) => ci.installment.id === row.installmentId);
    if (!comp) return;
    onSelectInstallment({ customer, loan, computed: comp });
  };

  const initials = customer.name
    .replace(/^\[Demo\]\s*/i, '')
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0] || '')
    .join('')
    .toUpperCase();

  const visibleSections =
    selectedSectionIdx === 'ALL'
      ? notebook.sections
      : [notebook.sections[selectedSectionIdx]].filter(Boolean);

  const statusColor =
    summary.status === 'COMPLETED'
      ? 'text-emerald-400'
      : summary.status === 'OVERDUE'
      ? 'text-red-400'
      : summary.status === 'INACTIVE'
      ? 'text-[#8E8778]'
      : 'text-emerald-400';

  return (
    <div className="space-y-5 pb-10">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-[#121216] border border-white/10 px-4 text-sm font-semibold text-[#F3E8D0] hover:border-[#D4A83A]/40"
        >
          <ArrowLeft className="h-4 w-4 text-[#F0CB6B]" />
          Back
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => exportCustomerLedgerCSV(customer, summary)}
            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-[#121216] border border-white/10 px-3.5 text-xs font-semibold text-[#C8BFA8] hover:text-[#F3E8D0]"
          >
            <Download className="h-4 w-4 text-[#F0CB6B]" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => exportCustomerLedgerPDF(customer, summary, route)}
            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl btn-gold-metallic px-4 text-xs font-bold"
          >
            <FileText className="h-4 w-4" />
            PDF
          </button>
        </div>
      </div>

      {/* Customer Ledger Header Card (Screens 12 & 14) */}
      <div className="rounded-3xl bg-[#121216] border border-[#D4A83A]/30 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/8">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#F0CB6B] to-[#9A7118] font-mono-num text-base font-bold text-[#12100B]">
              {initials || customer.customerNo}
            </div>
            <div className="min-w-0">
              <h2 className="text-xl sm:text-2xl font-bold text-[#F0CB6B] truncate">
                {customer.name}
              </h2>
              <p className="font-mono-num text-xs text-[#C8BFA8]">
                A/C No: {customer.customerNo} · <span className={`font-sans font-bold ${statusColor}`}>{summary.status}</span>
              </p>
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-4 text-xs text-[#C8BFA8]">
            <span className="inline-flex items-center gap-1 font-mono-num">
              <Phone className="h-3.5 w-3.5 text-[#D4A83A]" />
              {customer.mobile}
            </span>
            {customer.place && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-[#D4A83A]" />
                {customer.place}
              </span>
            )}
          </div>
        </div>

        {/* Key-Value Loan Specification Grid */}
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5 text-sm">
          <div>
            <p className="text-xs text-[#8E8778]">Loan Amount</p>
            <p className="mt-0.5 font-mono-num font-bold text-[#F3E8D0]">
              {formatRupees(loan.repaymentAmount)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#8E8778]">Upfront Deduction</p>
            <p className="mt-0.5 font-mono-num font-semibold text-[#C8BFA8]">
              {formatRupees(loan.upfrontDeduction)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#8E8778]">Collection Type</p>
            <p className="mt-0.5 font-semibold text-[#F3E8D0]">
              {loan.collectionType} ({formatRupees(loan.installmentAmount)})
              {loan.weekday ? ` · ${WEEKDAY_LABELS[loan.weekday].short}` : ''}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#8E8778]">Total Installments</p>
            <p className="mt-0.5 font-mono-num font-bold text-[#F3E8D0]">
              {loan.totalInstallments}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#8E8778]">Start Date</p>
            <p className="mt-0.5 font-mono-num text-xs font-semibold text-[#F3E8D0]">
              {formatLongDate(loan.startDate)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#8E8778]">End Date</p>
            <p className="mt-0.5 font-mono-num text-xs font-semibold text-[#F0CB6B]">
              {formatLongDate(loan.endDate)}
            </p>
          </div>
        </div>
      </div>

      {/* Collection Book | Summary Tabs (Screens 12 & 14) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#121216] border border-white/10">
          <button
            type="button"
            onClick={() => setViewTab('BOOK')}
            className={`min-h-[40px] rounded-lg px-4 text-xs sm:text-sm font-bold transition-colors ${
              viewTab === 'BOOK'
                ? 'btn-gold-metallic'
                : 'text-[#C8BFA8] hover:text-[#F3E8D0]'
            }`}
          >
            Collection Book · பேரேடு
          </button>
          <button
            type="button"
            onClick={() => setViewTab('SUMMARY')}
            className={`min-h-[40px] rounded-lg px-4 text-xs sm:text-sm font-bold transition-colors inline-flex items-center gap-1.5 ${
              viewTab === 'SUMMARY'
                ? 'btn-gold-metallic'
                : 'text-[#C8BFA8] hover:text-[#F3E8D0]'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Summary &amp; Audit ({customerPayments.length})
          </button>
        </div>

        {viewTab === 'BOOK' && (
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#121216] border border-white/8 overflow-x-auto">
            <button
              type="button"
              onClick={() => setSelectedSectionIdx('ALL')}
              className={`min-h-[34px] rounded-lg px-2.5 text-xs font-semibold whitespace-nowrap ${
                selectedSectionIdx === 'ALL'
                  ? 'bg-[#D4A83A]/20 text-[#F0CB6B]'
                  : 'text-[#8E8778] hover:text-[#F3E8D0]'
              }`}
            >
              All ({notebook.rows.length})
            </button>
            {notebook.sections.map((sec, idx) => (
              <button
                key={sec.label}
                type="button"
                onClick={() => setSelectedSectionIdx(idx)}
                className={`min-h-[34px] rounded-lg px-2.5 text-xs font-mono-num font-semibold whitespace-nowrap ${
                  selectedSectionIdx === idx
                    ? 'bg-[#D4A83A]/20 text-[#F0CB6B]'
                    : 'text-[#8E8778] hover:text-[#F3E8D0]'
                }`}
              >
                {sec.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {viewTab === 'BOOK' ? (
        <>
          {/* 3-Section Tamil Notebook Sheet (1-33, 34-66, 67-100+) */}
          <div
            className={`grid gap-4 ${
              selectedSectionIdx === 'ALL'
                ? 'grid-cols-1 xl:grid-cols-3'
                : 'grid-cols-1 max-w-2xl'
            }`}
          >
            {visibleSections.map((section) => (
              <div
                key={section.label}
                className="rounded-2xl bg-[#121216] border border-[#D4A83A]/25 overflow-hidden"
              >
                <div className="flex items-center justify-between bg-[#1A1A20] px-4 py-2 border-b border-[#D4A83A]/20">
                  <span className="text-xs font-bold text-[#F0CB6B]">
                    பக்கம் {section.label}
                  </span>
                  <span className="text-[11px] text-[#8E8778]">Tap row to edit</span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#070709] text-[#F0CB6B] border-b border-[#D4A83A]/25">
                        <th className="py-2.5 px-2 text-center font-semibold border-r border-white/8 w-11">
                          நாள்
                        </th>
                        <th className="py-2.5 px-2 text-left font-semibold border-r border-white/8">
                          தேதி
                        </th>
                        <th className="py-2.5 px-2 text-right font-semibold border-r border-white/8">
                          வரவு
                        </th>
                        <th className="py-2.5 px-2 text-right font-semibold">
                          பாக்கி
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06] font-mono-num">
                      {section.rows.map((row) => {
                        const isClickable = Boolean(row.installmentId);
                        const rowBg =
                          row.status === 'PARTIAL'
                            ? 'bg-amber-500/18 hover:bg-amber-500/25'
                            : row.status === 'MISSED'
                            ? 'bg-red-500/16 hover:bg-red-500/22'
                            : row.status === 'PAID'
                            ? 'bg-emerald-500/[0.07] hover:bg-emerald-500/14'
                            : isClickable
                            ? 'hover:bg-white/[0.04]'
                            : 'opacity-35';

                        const receivedColor =
                          row.status === 'PAID'
                            ? 'text-emerald-400 font-bold'
                            : row.status === 'PARTIAL'
                            ? 'text-amber-300 font-bold'
                            : row.status === 'MISSED'
                            ? 'text-red-400 font-semibold'
                            : 'text-[#8E8778]';

                        return (
                          <tr
                            key={row.serialNo}
                            onClick={() => isClickable && handleRowTap(row)}
                            className={`${rowBg} ${isClickable ? 'cursor-pointer' : ''} transition-colors`}
                          >
                            <td className="py-2 px-2 text-center text-[#C8BFA8] border-r border-white/8">
                              {row.serialNo}
                            </td>
                            <td className="py-2 px-2 text-[#F3E8D0] border-r border-white/8 whitespace-nowrap">
                              {row.dueDate ? formatDisplayDate(row.dueDate) : '—'}
                            </td>
                            <td
                              className={`py-2 px-2 text-right border-r border-white/8 whitespace-nowrap ${receivedColor}`}
                            >
                              {row.received > 0 ? (
                                <span>
                                  ₹{row.received.toLocaleString('en-IN')}
                                  {row.status === 'PARTIAL' && (
                                    <span className="ml-1 text-[10px] font-sans font-bold text-amber-200">
                                      (P)
                                    </span>
                                  )}
                                </span>
                              ) : row.status === 'MISSED' ? (
                                <span className="text-[11px] font-sans font-semibold">Missed</span>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="py-2 px-2 text-right text-[#F3E8D0] whitespace-nowrap">
                              {row.runningBalance !== null
                                ? `₹${row.runningBalance.toLocaleString('en-IN')}`
                                : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>

          {/* Dual Color Footer Blocks + Metallic Gold + Add Collection CTA (Exact Screen 12 & 14) */}
          <div className="grid grid-cols-2 gap-3.5">
            <div className="rounded-2xl bg-gradient-to-br from-[#1C6E39] to-[#104221] border border-emerald-400/25 p-4 text-center">
              <p className="text-xs font-medium text-emerald-100/90">TOTAL Collected (வரவு)</p>
              <p className="mt-1 font-mono-num text-2xl sm:text-3xl font-bold text-white">
                {formatRupees(notebook.totalCollected)}
              </p>
            </div>
            <div className="rounded-2xl bg-gradient-to-br from-[#9C2828] to-[#5E1414] border border-red-400/25 p-4 text-center">
              <p className="text-xs font-medium text-red-100/90">C/O Balance (பாக்கி)</p>
              <p className="mt-1 font-mono-num text-2xl sm:text-3xl font-bold text-white">
                {formatRupees(notebook.carryOverBalance)}
              </p>
            </div>
          </div>

          {nextUnpaidInstallment && (
            <button
              type="button"
              onClick={() =>
                onSelectInstallment({ customer, loan, computed: nextUnpaidInstallment })
              }
              className="w-full min-h-[52px] rounded-xl btn-gold-metallic text-base font-bold flex items-center justify-center gap-2"
            >
              <Plus className="h-5 w-5" strokeWidth={2.5} />
              Add Collection (நாள் #{nextUnpaidInstallment.installment.serialNo})
            </button>
          )}
        </>
      ) : (
        /* SUMMARY & APPEND-ONLY AUDIT TAB */
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-2xl bg-[#121216] border border-white/10 p-4 text-center">
            <div>
              <p className="text-xs text-[#8E8778]">Paid</p>
              <p className="mt-1 font-mono-num text-xl font-bold text-emerald-400">
                {summary.paidCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#8E8778]">Partial</p>
              <p className="mt-1 font-mono-num text-xl font-bold text-amber-400">
                {summary.partialCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#8E8778]">Missed</p>
              <p className="mt-1 font-mono-num text-xl font-bold text-red-400">
                {summary.missedCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#8E8778]">Remaining</p>
              <p className="mt-1 font-mono-num text-xl font-bold text-[#F3E8D0]">
                {summary.pendingCount}
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-[#121216] border border-white/10 p-5 space-y-3">
            <h3 className="text-base font-bold text-[#F3E8D0]">
              Append-Only Payment &amp; Void Log ({customerPayments.length})
            </h3>
            {customerPayments.length === 0 ? (
              <p className="text-sm text-[#8E8778]">No payments recorded yet.</p>
            ) : (
              <div className="divide-y divide-white/8">
                {customerPayments.map((p) => (
                  <div
                    key={p.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                  >
                    <div>
                      <p
                        className={`font-mono-num font-bold ${
                          p.status === 'VOIDED' ? 'line-through text-red-400' : 'text-emerald-400'
                        }`}
                      >
                        {formatRupees(p.amount)}{' '}
                        <span className="no-underline text-xs font-normal text-[#8E8778]">
                          · {formatLongDate(p.paymentDate)} · Day #{p.serialNo ?? '-'} · {p.status}
                        </span>
                      </p>
                      {p.remark && <p className="text-xs text-[#C8BFA8] mt-0.5">{p.remark}</p>}
                      {p.status === 'VOIDED' && (
                        <p className="text-xs text-red-300 mt-0.5">
                          Void reason: {p.voidReason}
                        </p>
                      )}
                      {p.replacesPaymentId && (
                        <p className="text-xs text-[#F0CB6B] mt-0.5">
                          Replacement for voided #{p.replacesPaymentId.slice(0, 8)}
                        </p>
                      )}
                    </div>
                    <span className="font-mono-num text-[11px] text-[#8E8778]">
                      UUID: {p.id.slice(0, 8)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
