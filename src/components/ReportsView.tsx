import React, { useMemo, useState } from 'react';
import { Download, FileText } from 'lucide-react';
import type { LedgerDatabaseState, Weekday } from '../types/ledger';
import {
  computeLoanSummary,
  formatDisplayDate,
  formatLongDate,
  formatRupees,
  getTodayISO,
  MONTH_LABELS,
  WEEKDAY_LABELS,
} from '../engine/calculations';
import { exportTableToPDF, exportToCSV } from '../services/exporter';

type ReportTab = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOMERS' | 'AUDIT';

interface ReportsViewProps {
  state: LedgerDatabaseState;
  onOpenLedger: (customerId: string) => void;
}

export const ReportsView: React.FC<ReportsViewProps> = ({ state, onOpenLedger }) => {
  const todayStr = getTodayISO();
  const [tab, setTab] = useState<ReportTab>('DAILY');
  const [reportDate, setReportDate] = useState(todayStr);
  const [reportYear, setReportYear] = useState(Number(todayStr.slice(0, 4)));

  const customerMap = useMemo(
    () => new Map(state.customers.map((c) => [c.id, c])),
    [state.customers]
  );
  const routeMap = useMemo(
    () => new Map(state.routes.map((r) => [r.id, r])),
    [state.routes]
  );

  const loanSummaries = useMemo(
    () =>
      state.loans.map((loan) =>
        computeLoanSummary(
          loan,
          state.installments,
          state.payments,
          customerMap.get(loan.customerId),
          todayStr
        )
      ),
    [state.loans, state.installments, state.payments, customerMap, todayStr]
  );

  // 1. DAILY REPORT DATA
  const dailyReport = useMemo(() => {
    const rows: Array<{
      customerId: string;
      customerNo: string;
      name: string;
      type: string;
      expected: number;
      collected: number;
      pending: number;
      status: string;
    }> = [];
    for (const s of loanSummaries) {
      if (s.status === 'INACTIVE') continue;
      const c = customerMap.get(s.loan.customerId);
      if (!c) continue;
      const inst = s.installments.find((ci) => ci.installment.dueDate === reportDate);
      if (inst) {
        rows.push({
          customerId: c.id,
          customerNo: c.customerNo,
          name: c.name,
          type: s.loan.collectionType,
          expected: inst.installment.expectedAmount,
          collected: inst.received,
          pending: inst.pending,
          status: inst.status,
        });
      }
    }
    const expected = rows.reduce((sum, r) => sum + r.expected, 0);
    const collected = rows.reduce((sum, r) => sum + r.collected, 0);
    const pending = rows.reduce((sum, r) => sum + r.pending, 0);
    return { rows, expected, collected, pending };
  }, [loanSummaries, customerMap, reportDate]);

  // 2. WEEKLY REPORT (Per Weekday & Per Area/Route)
  const weeklyReport = useMemo(() => {
    const byWeekday = ([1, 2, 3, 4, 5, 6, 7] as Weekday[]).map((wd) => {
      const matching = loanSummaries.filter(
        (s) => s.loan.collectionType === 'WEEKLY' && s.loan.weekday === wd && s.status !== 'INACTIVE'
      );
      const expectedPerWeek = matching.reduce((sum, s) => sum + s.loan.installmentAmount, 0);
      const totalCollected = matching.reduce((sum, s) => sum + s.totalCollected, 0);
      const totalOutstanding = matching.reduce((sum, s) => sum + Math.max(0, s.outstandingBalance), 0);
      return {
        weekday: wd,
        label: `${WEEKDAY_LABELS[wd].full} (${WEEKDAY_LABELS[wd].tamil})`,
        accounts: matching.length,
        expectedPerWeek,
        totalCollected,
        totalOutstanding,
      };
    });

    const areaBuckets = new Map<
      string,
      { routeName: string; accounts: number; expectedPerWeek: number; collected: number; outstanding: number }
    >();
    for (const s of loanSummaries) {
      if (s.loan.collectionType !== 'WEEKLY' || s.status === 'INACTIVE') continue;
      const rKey = s.loan.routeId || 'UNASSIGNED';
      const rName = s.loan.routeId ? routeMap.get(s.loan.routeId)?.name || 'Unknown' : 'Unassigned';
      const bucket = areaBuckets.get(rKey) || {
        routeName: rName,
        accounts: 0,
        expectedPerWeek: 0,
        collected: 0,
        outstanding: 0,
      };
      bucket.accounts++;
      bucket.expectedPerWeek += s.loan.installmentAmount;
      bucket.collected += s.totalCollected;
      bucket.outstanding += Math.max(0, s.outstandingBalance);
      areaBuckets.set(rKey, bucket);
    }

    return { byWeekday, byArea: Array.from(areaBuckets.values()) };
  }, [loanSummaries, routeMap]);

  // 3. MONTHLY SUMMARY REPORT
  const monthlyReport = useMemo(() => {
    const activePayments = state.payments.filter((p) => p.status === 'ACTIVE');
    return MONTH_LABELS.map((label, idx) => {
      const prefix = `${reportYear}-${String(idx + 1).padStart(2, '0')}`;
      const expected = state.installments
        .filter((i) => i.dueDate.startsWith(prefix))
        .reduce((sum, i) => sum + i.expectedAmount, 0);
      const collected = activePayments
        .filter((p) => p.paymentDate.startsWith(prefix))
        .reduce((sum, p) => sum + p.amount, 0);
      return {
        month: `${label} ${reportYear}`,
        expected,
        collected,
        pending: Math.max(0, expected - collected),
      };
    });
  }, [state.installments, state.payments, reportYear]);

  // 4. CUSTOMER-WISE HISTORY
  const customerHistory = useMemo(() => {
    return loanSummaries
      .map((s) => {
        const c = customerMap.get(s.loan.customerId);
        return {
          customerId: s.loan.customerId,
          customerNo: c?.customerNo || '---',
          name: c?.name || 'Unknown',
          type: s.loan.collectionType,
          repayment: s.loan.repaymentAmount,
          deduction: s.loan.upfrontDeduction,
          collected: s.totalCollected,
          outstanding: s.outstandingBalance,
          status: s.status,
        };
      })
      .sort((a, b) => a.customerNo.localeCompare(b.customerNo));
  }, [loanSummaries, customerMap]);

  const handleExportCSV = () => {
    if (tab === 'DAILY') {
      exportToCSV(
        `daily-report-${reportDate}.csv`,
        ['Account No', 'Name', 'Type', 'Expected (₹)', 'Collected (₹)', 'Pending (₹)', 'Status'],
        dailyReport.rows.map((r) => [
          r.customerNo,
          r.name,
          r.type,
          r.expected,
          r.collected,
          r.pending,
          r.status,
        ])
      );
    } else if (tab === 'WEEKLY') {
      exportToCSV(
        `weekly-report-${todayStr}.csv`,
        ['Weekday / Area', 'Accounts', 'Weekly Expected (₹)', 'Total Collected (₹)', 'Outstanding (₹)'],
        [
          ...weeklyReport.byWeekday.map((w) => [
            w.label,
            w.accounts,
            w.expectedPerWeek,
            w.totalCollected,
            w.totalOutstanding,
          ]),
          ['--- BY ROUTE / AREA ---', '', '', '', ''],
          ...weeklyReport.byArea.map((a) => [
            a.routeName,
            a.accounts,
            a.expectedPerWeek,
            a.collected,
            a.outstanding,
          ]),
        ]
      );
    } else if (tab === 'MONTHLY') {
      exportToCSV(
        `monthly-summary-${reportYear}.csv`,
        ['Month', 'Expected (₹)', 'Collected (₹)', 'Pending (₹)'],
        monthlyReport.map((m) => [m.month, m.expected, m.collected, m.pending])
      );
    } else if (tab === 'CUSTOMERS') {
      exportToCSV(
        `customer-history-${todayStr}.csv`,
        ['No', 'Customer Name', 'Type', 'Repayment (₹)', 'Deduction (₹)', 'Collected (₹)', 'Balance (₹)', 'Status'],
        customerHistory.map((c) => [
          c.customerNo,
          c.name,
          c.type,
          c.repayment,
          c.deduction,
          c.collected,
          c.outstanding,
          c.status,
        ])
      );
    } else {
      exportToCSV(
        `audit-log-${todayStr}.csv`,
        ['Timestamp', 'Action', 'Entity', 'Summary'],
        state.auditLogs.map((a) => [a.timestamp, a.action, a.entityType, a.summary])
      );
    }
  };

  const handleExportPDF = () => {
    if (tab === 'DAILY') {
      exportTableToPDF({
        filename: `daily-report-${reportDate}.pdf`,
        title: 'Daily Collection Report',
        subtitle: formatLongDate(reportDate),
        summaryPairs: [
          { label: 'Expected', value: `Rs. ${dailyReport.expected.toLocaleString('en-IN')}` },
          { label: 'Collected', value: `Rs. ${dailyReport.collected.toLocaleString('en-IN')}` },
          { label: 'Pending', value: `Rs. ${dailyReport.pending.toLocaleString('en-IN')}` },
        ],
        columns: [
          { header: 'No.', width: 16 },
          { header: 'Customer', width: 58 },
          { header: 'Expected', width: 28, align: 'right' },
          { header: 'Collected', width: 28, align: 'right' },
          { header: 'Pending', width: 26, align: 'right' },
          { header: 'Status', width: 24, align: 'right' },
        ],
        rows: dailyReport.rows.map((r) => [
          r.customerNo,
          r.name,
          r.expected.toLocaleString('en-IN'),
          r.collected.toLocaleString('en-IN'),
          r.pending.toLocaleString('en-IN'),
          r.status,
        ]),
      });
    } else if (tab === 'WEEKLY') {
      exportTableToPDF({
        filename: `weekly-report-${todayStr}.pdf`,
        title: 'Weekly Report (Weekday & Route)',
        subtitle: formatLongDate(todayStr),
        summaryPairs: [
          { label: 'Routes', value: String(weeklyReport.byArea.length) },
          {
            label: 'Weekly Accounts',
            value: String(weeklyReport.byWeekday.reduce((s, w) => s + w.accounts, 0)),
          },
        ],
        columns: [
          { header: 'Weekday / Area', width: 62 },
          { header: 'Accts', width: 18, align: 'right' },
          { header: 'Wk Expected', width: 32, align: 'right' },
          { header: 'Collected', width: 34, align: 'right' },
          { header: 'Outstanding', width: 34, align: 'right' },
        ],
        rows: [
          ...weeklyReport.byWeekday.map((w) => [
            WEEKDAY_LABELS[w.weekday].full,
            String(w.accounts),
            w.expectedPerWeek.toLocaleString('en-IN'),
            w.totalCollected.toLocaleString('en-IN'),
            w.totalOutstanding.toLocaleString('en-IN'),
          ]),
          ...weeklyReport.byArea.map((a) => [
            `Route: ${a.routeName}`,
            String(a.accounts),
            a.expectedPerWeek.toLocaleString('en-IN'),
            a.collected.toLocaleString('en-IN'),
            a.outstanding.toLocaleString('en-IN'),
          ]),
        ],
      });
    } else if (tab === 'MONTHLY') {
      const totalExp = monthlyReport.reduce((s, m) => s + m.expected, 0);
      const totalCol = monthlyReport.reduce((s, m) => s + m.collected, 0);
      exportTableToPDF({
        filename: `monthly-summary-${reportYear}.pdf`,
        title: `Monthly Collection Summary (${reportYear})`,
        subtitle: `Generated ${formatLongDate(todayStr)}`,
        summaryPairs: [
          { label: 'Year Expected', value: `Rs. ${totalExp.toLocaleString('en-IN')}` },
          { label: 'Year Collected', value: `Rs. ${totalCol.toLocaleString('en-IN')}` },
        ],
        columns: [
          { header: 'Month', width: 52 },
          { header: 'Expected (Rs)', width: 42, align: 'right' },
          { header: 'Collected (Rs)', width: 42, align: 'right' },
          { header: 'Pending (Rs)', width: 44, align: 'right' },
        ],
        rows: monthlyReport.map((m) => [
          m.month,
          m.expected.toLocaleString('en-IN'),
          m.collected.toLocaleString('en-IN'),
          m.pending.toLocaleString('en-IN'),
        ]),
      });
    } else {
      exportTableToPDF({
        filename: `customer-history-${todayStr}.pdf`,
        title: 'Customer-wise Balance Sheet',
        subtitle: formatLongDate(todayStr),
        summaryPairs: [
          { label: 'Accounts', value: String(customerHistory.length) },
          {
            label: 'Total Collected',
            value: `Rs. ${customerHistory.reduce((s, c) => s + c.collected, 0).toLocaleString('en-IN')}`,
          },
          {
            label: 'Total Outstanding',
            value: `Rs. ${customerHistory.reduce((s, c) => s + Math.max(0, c.outstanding), 0).toLocaleString('en-IN')}`,
          },
        ],
        columns: [
          { header: 'No.', width: 14 },
          { header: 'Customer', width: 48 },
          { header: 'Type', width: 22 },
          { header: 'Repay', width: 26, align: 'right' },
          { header: 'Collected', width: 26, align: 'right' },
          { header: 'Balance', width: 24, align: 'right' },
          { header: 'Status', width: 20, align: 'right' },
        ],
        rows: customerHistory.map((c) => [
          c.customerNo,
          c.name,
          c.type,
          c.repayment.toLocaleString('en-IN'),
          c.collected.toLocaleString('en-IN'),
          c.outstanding.toLocaleString('en-IN'),
          c.status,
        ]),
      });
    }
  };

  return (
    <div className="space-y-5 pb-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[#F3E8D0]">Reports &amp; Audit Trail</h2>
          <p className="text-xs text-[#8E8778]">அறிக்கைகள் · Export real database totals to PDF or Excel CSV</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCSV}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#121216] border border-white/10 px-4 text-xs font-semibold text-[#F3E8D0] hover:border-[#D4A83A]/40"
          >
            <Download className="h-4 w-4 text-[#F0CB6B]" />
            Export CSV
          </button>
          {tab !== 'AUDIT' && (
            <button
              type="button"
              onClick={handleExportPDF}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl btn-gold-metallic px-4 text-xs font-bold"
            >
              <FileText className="h-4 w-4" />
              Export to PDF
            </button>
          )}
        </div>
      </div>

      {/* Report Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-[#121216] border border-white/10 overflow-x-auto">
        {(
          [
            { id: 'DAILY', label: 'Daily' },
            { id: 'WEEKLY', label: 'Weekly & Area' },
            { id: 'MONTHLY', label: 'Monthly' },
            { id: 'CUSTOMERS', label: 'Customer Wise' },
            { id: 'AUDIT', label: `Audit Log (${state.auditLogs.length})` },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`min-h-[40px] rounded-lg px-3.5 text-xs font-bold whitespace-nowrap transition-colors ${
              tab === item.id
                ? 'btn-gold-metallic'
                : 'text-[#C8BFA8] hover:text-[#F3E8D0]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB 1: DAILY REPORT (Screen 15 2x2 Color Cards) */}
      {tab === 'DAILY' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#121216] border border-[#D4A83A]/20 p-4">
            <div className="flex items-center gap-3">
              <label className="text-sm font-medium text-[#C8BFA8]">Date:</label>
              <input
                type="date"
                value={reportDate}
                onChange={(e) => setReportDate(e.target.value)}
                className="min-h-[42px] rounded-xl bg-[#1A1A20] border border-white/10 px-3 text-sm font-mono-num text-[#F3E8D0]"
              />
            </div>
            <span className="text-xs text-[#8E8778]">{formatLongDate(reportDate)}</span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-gradient-to-br from-[#2860C2] to-[#163878] border border-blue-300/20 p-4">
              <p className="text-xs font-medium text-blue-100/90">Customers</p>
              <p className="mt-1.5 font-mono-num text-2xl sm:text-3xl font-bold text-white">
                {dailyReport.rows.length}
              </p>
            </div>
            <div className="rounded-2xl bg-gradient-to-br from-[#208344] to-[#115027] border border-emerald-300/20 p-4">
              <p className="text-xs font-medium text-emerald-100/90">Collected</p>
              <p className="mt-1.5 font-mono-num text-2xl sm:text-3xl font-bold text-white truncate">
                {formatRupees(dailyReport.collected)}
              </p>
            </div>
            <div className="rounded-2xl bg-gradient-to-br from-[#B82D2D] to-[#741818] border border-red-300/20 p-4">
              <p className="text-xs font-medium text-red-100/90">Pending</p>
              <p className="mt-1.5 font-mono-num text-2xl sm:text-3xl font-bold text-white truncate">
                {formatRupees(dailyReport.pending)}
              </p>
            </div>
            <div className="rounded-2xl bg-gradient-to-br from-[#6138B8] to-[#3B1E78] border border-purple-300/20 p-4">
              <p className="text-xs font-medium text-purple-100/90">Total Due</p>
              <p className="mt-1.5 font-mono-num text-2xl sm:text-3xl font-bold text-white truncate">
                {formatRupees(dailyReport.expected)}
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-[#141418] border border-white/8 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#0C0C0E] text-xs text-[#D4A83A] border-b border-white/8">
                  <th className="py-3 px-4 text-left">Account</th>
                  <th className="py-3 px-4 text-left">Type</th>
                  <th className="py-3 px-4 text-right">Expected</th>
                  <th className="py-3 px-4 text-right">Collected</th>
                  <th className="py-3 px-4 text-right">Pending</th>
                  <th className="py-3 px-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {dailyReport.rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-[#8E8778]">
                      No installments due on {formatDisplayDate(reportDate)}.
                    </td>
                  </tr>
                ) : (
                  dailyReport.rows.map((r) => (
                    <tr
                      key={r.customerId}
                      onClick={() => onOpenLedger(r.customerId)}
                      className="hover:bg-white/[0.03] cursor-pointer"
                    >
                      <td className="py-3 px-4">
                        <span className="font-mono-num font-bold text-[#D4A83A] mr-2">#{r.customerNo}</span>
                        <span className="font-medium text-[#F3E8D0]">{r.name}</span>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#C8BFA8]">{r.type}</td>
                      <td className="py-3 px-4 text-right font-mono-num">{formatRupees(r.expected)}</td>
                      <td className="py-3 px-4 text-right font-mono-num text-emerald-400">{formatRupees(r.collected)}</td>
                      <td className="py-3 px-4 text-right font-mono-num text-amber-400">{formatRupees(r.pending)}</td>
                      <td className="py-3 px-4 text-right text-xs font-semibold">{r.status}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: WEEKLY (PER WEEKDAY & PER AREA) */}
      {tab === 'WEEKLY' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-[#141418] border border-white/8 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/8">
              <h3 className="text-sm font-bold text-[#D4A83A]">By Weekday (Mon–Sun)</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#0C0C0E] text-xs text-[#8E8778] border-b border-white/8">
                    <th className="py-2.5 px-4 text-left">Weekday</th>
                    <th className="py-2.5 px-3 text-right">Accts</th>
                    <th className="py-2.5 px-3 text-right">Wk Due</th>
                    <th className="py-2.5 px-4 text-right">Outstanding</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8">
                  {weeklyReport.byWeekday.map((w) => (
                    <tr key={w.weekday}>
                      <td className="py-3 px-4 text-[#F3E8D0] font-medium">{w.label}</td>
                      <td className="py-3 px-3 text-right font-mono-num text-[#C8BFA8]">{w.accounts}</td>
                      <td className="py-3 px-3 text-right font-mono-num text-[#D4A83A]">{formatRupees(w.expectedPerWeek)}</td>
                      <td className="py-3 px-4 text-right font-mono-num text-[#F3E8D0]">{formatRupees(w.totalOutstanding)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-2xl bg-[#141418] border border-white/8 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/8">
              <h3 className="text-sm font-bold text-[#D4A83A]">By Area / Route</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#0C0C0E] text-xs text-[#8E8778] border-b border-white/8">
                    <th className="py-2.5 px-4 text-left">Route / Area</th>
                    <th className="py-2.5 px-3 text-right">Accts</th>
                    <th className="py-2.5 px-3 text-right">Collected</th>
                    <th className="py-2.5 px-4 text-right">Outstanding</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8">
                  {weeklyReport.byArea.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-[#8E8778]">
                        No active weekly loans yet.
                      </td>
                    </tr>
                  ) : (
                    weeklyReport.byArea.map((a) => (
                      <tr key={a.routeName}>
                        <td className="py-3 px-4 text-[#F3E8D0] font-medium">{a.routeName}</td>
                        <td className="py-3 px-3 text-right font-mono-num text-[#C8BFA8]">{a.accounts}</td>
                        <td className="py-3 px-3 text-right font-mono-num text-emerald-400">{formatRupees(a.collected)}</td>
                        <td className="py-3 px-4 text-right font-mono-num text-[#F3E8D0]">{formatRupees(a.outstanding)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: MONTHLY SUMMARY */}
      {tab === 'MONTHLY' && (
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-2xl bg-[#141418] border border-white/8 p-4">
            <span className="text-sm text-[#C8BFA8]">Year:</span>
            <button
              type="button"
              onClick={() => setReportYear((y) => y - 1)}
              className="min-h-[38px] rounded-lg bg-[#1C1C22] px-3 text-xs font-semibold text-[#F3E8D0]"
            >
              {reportYear - 1}
            </button>
            <span className="font-mono-num text-base font-bold text-[#D4A83A] px-2">{reportYear}</span>
            <button
              type="button"
              onClick={() => setReportYear((y) => y + 1)}
              className="min-h-[38px] rounded-lg bg-[#1C1C22] px-3 text-xs font-semibold text-[#F3E8D0]"
            >
              {reportYear + 1}
            </button>
          </div>

          <div className="rounded-2xl bg-[#141418] border border-white/8 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#0C0C0E] text-xs text-[#D4A83A] border-b border-white/8">
                  <th className="py-3 px-4 text-left">Month</th>
                  <th className="py-3 px-4 text-right">Expected</th>
                  <th className="py-3 px-4 text-right">Collected</th>
                  <th className="py-3 px-4 text-right">Pending</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8 font-mono-num">
                {monthlyReport.map((m) => (
                  <tr key={m.month}>
                    <td className="py-3 px-4 font-sans font-medium text-[#F3E8D0]">{m.month}</td>
                    <td className="py-3 px-4 text-right text-[#C8BFA8]">{formatRupees(m.expected)}</td>
                    <td className="py-3 px-4 text-right text-emerald-400">{formatRupees(m.collected)}</td>
                    <td className="py-3 px-4 text-right text-amber-400">{formatRupees(m.pending)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: CUSTOMER-WISE HISTORY */}
      {tab === 'CUSTOMERS' && (
        <div className="rounded-2xl bg-[#141418] border border-white/8 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#0C0C0E] text-xs text-[#D4A83A] border-b border-white/8">
                <th className="py-3 px-4 text-left">Account</th>
                <th className="py-3 px-4 text-left">Type</th>
                <th className="py-3 px-4 text-right">Repayment</th>
                <th className="py-3 px-4 text-right">Deduction</th>
                <th className="py-3 px-4 text-right">Collected</th>
                <th className="py-3 px-4 text-right">Balance</th>
                <th className="py-3 px-4 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {customerHistory.map((c) => (
                <tr
                  key={c.customerId}
                  onClick={() => onOpenLedger(c.customerId)}
                  className="hover:bg-white/[0.03] cursor-pointer"
                >
                  <td className="py-3 px-4">
                    <span className="font-mono-num font-bold text-[#D4A83A] mr-2">#{c.customerNo}</span>
                    <span className="font-medium text-[#F3E8D0]">{c.name}</span>
                  </td>
                  <td className="py-3 px-4 text-xs text-[#C8BFA8]">{c.type}</td>
                  <td className="py-3 px-4 text-right font-mono-num">{formatRupees(c.repayment)}</td>
                  <td className="py-3 px-4 text-right font-mono-num text-[#8E8778]">{formatRupees(c.deduction)}</td>
                  <td className="py-3 px-4 text-right font-mono-num text-emerald-400">{formatRupees(c.collected)}</td>
                  <td className="py-3 px-4 text-right font-mono-num font-bold text-[#F3E8D0]">{formatRupees(c.outstanding)}</td>
                  <td className="py-3 px-4 text-right text-xs font-semibold">{c.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 5: AUDIT LOG */}
      {tab === 'AUDIT' && (
        <div className="rounded-2xl bg-[#141418] border border-white/8 divide-y divide-white/8">
          {state.auditLogs.length === 0 ? (
            <p className="p-8 text-center text-sm text-[#8E8778]">No audit log entries yet.</p>
          ) : (
            state.auditLogs.slice(0, 100).map((entry) => (
              <div key={entry.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-sm text-[#F3E8D0]">{entry.summary}</p>
                  <p className="text-xs text-[#8E8778] mt-0.5">
                    {entry.action} · {entry.entityType}
                  </p>
                </div>
                <span className="font-mono-num text-xs text-[#8E8778] whitespace-nowrap">
                  {new Date(entry.timestamp).toLocaleString('en-IN')}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
