import type {
  AccountStatus,
  CollectionType,
  ComputedInstallment,
  ComputedLoanSummary,
  Customer,
  Installment,
  InstallmentStatus,
  LedgerDatabaseState,
  Loan,
  NotebookLedgerRow,
  Payment,
  SchedulePreview,
  Weekday,
} from '../types/ledger';

export const WEEKDAY_LABELS: Record<Weekday, { short: string; full: string; tamil: string }> = {
  1: { short: 'Mon', full: 'Monday', tamil: 'திங்கள்' },
  2: { short: 'Tue', full: 'Tuesday', tamil: 'செவ்வாய்' },
  3: { short: 'Wed', full: 'Wednesday', tamil: 'புதன்' },
  4: { short: 'Thu', full: 'Thursday', tamil: 'வியாழன்' },
  5: { short: 'Fri', full: 'Friday', tamil: 'வெள்ளி' },
  6: { short: 'Sat', full: 'Saturday', tamil: 'சனி' },
  7: { short: 'Sun', full: 'Sunday', tamil: 'ஞாயிறு' },
};

export const MONTH_LABELS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

export function assertPositiveInt(value: number, fieldName: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${fieldName} must be a positive integer (rupees).`);
  }
}

export function assertNonNegativeInt(value: number, fieldName: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${fieldName} must be a non-negative integer (rupees).`);
  }
}

export function formatRupees(amount: number): string {
  const safe = Math.trunc(amount);
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  return `${sign}₹${abs.toLocaleString('en-IN')}`;
}

export function formatCustomerNo(seq: number): string {
  return String(seq).padStart(3, '0');
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseISODate(iso: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) {
    throw new Error(`Invalid ISO date string: ${iso}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return { year, month, day };
}

export function toISODate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  const days = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return days[month - 1];
}

/** Add calendar days cleanly using UTC date arithmetic to prevent DST/timezone drift */
export function addDaysISO(iso: string, deltaDays: number): string {
  const { year, month, day } = parseISODate(iso);
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return toISODate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/** Returns ISO weekday: 1=Mon .. 7=Sun */
export function getISOWeekday(iso: string): Weekday {
  const { year, month, day } = parseISODate(iso);
  const jsDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay(); // 0=Sun..6=Sat
  return (jsDay === 0 ? 7 : jsDay) as Weekday;
}

/** Returns Monday YYYY-MM-DD of the week containing the given date */
export function getWeekStartMonday(iso: string): string {
  const wd = getISOWeekday(iso);
  return addDaysISO(iso, -(wd - 1));
}

export function formatDisplayDate(iso: string): string {
  if (!iso) return '—';
  const { year, month, day } = parseISODate(iso);
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${String(year).slice(-2)}`;
}

export function formatLongDate(iso: string): string {
  if (!iso) return '—';
  const { year, month, day } = parseISODate(iso);
  return `${String(day).padStart(2, '0')} ${MONTH_LABELS[month - 1]} ${year}`;
}

/**
 * Generates exact integer installment schedule for DAILY, WEEKLY, or MONTHLY loans.
 * Guarantees sum(expectedAmount) === repaymentAmount by adjusting the last installment.
 */
export function generateSchedule(params: {
  repaymentAmount: number;
  collectionType: CollectionType;
  installmentAmount: number;
  startDate: string;
  weekday?: Weekday;
}): SchedulePreview {
  const { repaymentAmount, collectionType, installmentAmount, startDate, weekday } = params;

  assertPositiveInt(repaymentAmount, 'Repayment amount');
  assertPositiveInt(installmentAmount, 'Installment amount');
  if (installmentAmount > repaymentAmount) {
    throw new Error('Installment amount cannot exceed total repayment amount.');
  }
  parseISODate(startDate);

  const count = Math.ceil(repaymentAmount / installmentAmount);
  const remainder = repaymentAmount - installmentAmount * (count - 1);
  const lastInstallmentAmount = remainder;

  const installments: Array<{ serialNo: number; dueDate: string; expectedAmount: number }> = [];

  if (collectionType === 'DAILY') {
    for (let i = 0; i < count; i++) {
      installments.push({
        serialNo: i + 1,
        dueDate: addDaysISO(startDate, i),
        expectedAmount: i === count - 1 ? lastInstallmentAmount : installmentAmount,
      });
    }
  } else if (collectionType === 'WEEKLY') {
    const targetWeekday: Weekday = weekday ?? getISOWeekday(startDate);
    const startWd = getISOWeekday(startDate);
    const offset = (targetWeekday - startWd + 7) % 7;
    const firstDueDate = addDaysISO(startDate, offset);
    for (let i = 0; i < count; i++) {
      installments.push({
        serialNo: i + 1,
        dueDate: addDaysISO(firstDueDate, i * 7),
        expectedAmount: i === count - 1 ? lastInstallmentAmount : installmentAmount,
      });
    }
  } else {
    // MONTHLY: same day each month; clamp to last valid day of shorter months (handles leap years)
    const { year: startYear, month: startMonth, day: anchorDay } = parseISODate(startDate);
    for (let i = 0; i < count; i++) {
      const totalMonths = startYear * 12 + (startMonth - 1) + i;
      const year = Math.floor(totalMonths / 12);
      const month = (totalMonths % 12) + 1;
      const clampedDay = Math.min(anchorDay, daysInMonth(year, month));
      installments.push({
        serialNo: i + 1,
        dueDate: toISODate(year, month, clampedDay),
        expectedAmount: i === count - 1 ? lastInstallmentAmount : installmentAmount,
      });
    }
  }

  return {
    totalInstallments: count,
    firstDates: installments.slice(0, 4).map((x) => x.dueDate),
    endDate: installments[installments.length - 1].dueDate,
    lastInstallmentAmount,
    installments,
  };
}

export function computeInstallmentStatus(
  expectedAmount: number,
  receivedAmount: number,
  dueDate: string,
  todayStr: string
): InstallmentStatus {
  if (receivedAmount >= expectedAmount) return 'PAID';
  if (receivedAmount > 0) return 'PARTIAL';
  if (dueDate < todayStr) return 'MISSED';
  return 'PENDING';
}

/**
 * Computes loan totals, dynamic outstanding balance, and installment statuses.
 * Outstanding balance is NEVER stored — always computed from repaymentAmount - sum(activePayments).
 */
export function computeLoanSummary(
  loan: Loan,
  allInstallments: Installment[],
  allPayments: Payment[],
  customer: Customer | undefined,
  todayStr: string = getTodayISO()
): ComputedLoanSummary {
  const loanInstallments = allInstallments
    .filter((i) => i.loanId === loan.id)
    .sort((a, b) => a.serialNo - b.serialNo);

  const loanPayments = allPayments.filter((p) => p.loanId === loan.id);
  const activePaymentsAll = loanPayments.filter((p) => p.status === 'ACTIVE');

  const totalCollected = activePaymentsAll.reduce((sum, p) => sum + p.amount, 0);
  const outstandingBalance = loan.repaymentAmount - totalCollected;

  let paidCount = 0;
  let partialCount = 0;
  let missedCount = 0;
  let pendingCount = 0;

  const computedInstallments: ComputedInstallment[] = loanInstallments.map((inst) => {
    const instPayments = loanPayments.filter((p) => p.installmentId === inst.id);
    const active = instPayments.filter((p) => p.status === 'ACTIVE');
    const voided = instPayments.filter((p) => p.status === 'VOIDED');
    const received = active.reduce((sum, p) => sum + p.amount, 0);
    const pending = Math.max(0, inst.expectedAmount - received);
    const status = computeInstallmentStatus(inst.expectedAmount, received, inst.dueDate, todayStr);

    if (status === 'PAID') paidCount++;
    else if (status === 'PARTIAL') partialCount++;
    else if (status === 'MISSED') missedCount++;
    else pendingCount++;

    return {
      installment: inst,
      received,
      pending,
      status,
      activePayments: active,
      voidedPayments: voided,
    };
  });

  let status: AccountStatus;
  if (customer?.isInactive || loan.isInactive) {
    status = 'INACTIVE';
  } else if (outstandingBalance <= 0) {
    status = 'COMPLETED';
  } else if (missedCount > 0 || (todayStr > loan.endDate && outstandingBalance > 0)) {
    status = 'OVERDUE';
  } else {
    status = 'ACTIVE';
  }

  return {
    loan,
    totalCollected,
    outstandingBalance,
    status,
    paidCount,
    partialCount,
    missedCount,
    pendingCount,
    installments: computedInstallments,
  };
}

/**
 * Builds the authentic Tamil handwritten notebook ledger rows:
 * Minimum 100 numbered rows (sections 1-33, 34-66, 67-100), expanding automatically if schedule > 100.
 * Running balance (பாக்கி) reflects the exact balance remaining after each entry.
 */
export function buildNotebookLedgerRows(
  summary: ComputedLoanSummary
): {
  rows: NotebookLedgerRow[];
  sections: Array<{ label: string; start: number; end: number; rows: NotebookLedgerRow[] }>;
  totalCollected: number;
  carryOverBalance: number;
} {
  const totalSlots = Math.max(100, summary.installments.length);
  const rows: NotebookLedgerRow[] = [];

  let runningBalance = summary.loan.repaymentAmount;

  for (let serial = 1; serial <= totalSlots; serial++) {
    const comp = summary.installments.find((c) => c.installment.serialNo === serial);
    if (comp) {
      if (comp.received > 0) {
        runningBalance -= comp.received;
      }
      rows.push({
        serialNo: serial,
        installmentId: comp.installment.id,
        dueDate: comp.installment.dueDate,
        expectedAmount: comp.installment.expectedAmount,
        received: comp.received,
        runningBalance: comp.received > 0 ? runningBalance : null,
        status: comp.status,
        activePayments: comp.activePayments,
        voidedPayments: comp.voidedPayments,
      });
    } else {
      rows.push({
        serialNo: serial,
        received: 0,
        runningBalance: null,
        status: 'EMPTY',
        activePayments: [],
        voidedPayments: [],
      });
    }
  }

  // Standard 3 sections for 100 rows: 1-33, 34-66, 67-100; extra sections of 34 if longer
  const sections: Array<{ label: string; start: number; end: number; rows: NotebookLedgerRow[] }> = [
    { label: '1 – 33', start: 1, end: 33, rows: rows.slice(0, 33) },
    { label: '34 – 66', start: 34, end: 66, rows: rows.slice(33, 66) },
    { label: '67 – 100', start: 67, end: 100, rows: rows.slice(66, 100) },
  ];

  let cursor = 100;
  while (cursor < rows.length) {
    const end = Math.min(cursor + 34, rows.length);
    sections.push({
      label: `${cursor + 1} – ${end}`,
      start: cursor + 1,
      end,
      rows: rows.slice(cursor, end),
    });
    cursor = end;
  }

  return {
    rows,
    sections,
    totalCollected: summary.totalCollected,
    carryOverBalance: summary.outstandingBalance,
  };
}

export interface DashboardMetrics {
  totalCustomers: number;
  activeLoans: number;
  completedLoans: number;
  overdueLoans: number;
  todayCollection: number;
  monthCollection: number;
  totalOutstanding: number;
  todayExpected: number;
  todayPending: number;
  todayDueRows: Array<{
    customer: Customer;
    loan: Loan;
    computed: ComputedInstallment;
    loanSummary: ComputedLoanSummary;
  }>;
}

export function computeDashboardMetrics(
  state: LedgerDatabaseState,
  todayStr: string = getTodayISO()
): DashboardMetrics {
  const monthPrefix = todayStr.slice(0, 7); // YYYY-MM

  const customerMap = new Map(state.customers.map((c) => [c.id, c]));
  const loanSummaries = state.loans.map((loan) =>
    computeLoanSummary(loan, state.installments, state.payments, customerMap.get(loan.customerId), todayStr)
  );

  let activeLoans = 0;
  let completedLoans = 0;
  let overdueLoans = 0;
  let totalOutstanding = 0;

  for (const s of loanSummaries) {
    if (s.status === 'ACTIVE') activeLoans++;
    else if (s.status === 'COMPLETED') completedLoans++;
    else if (s.status === 'OVERDUE') {
      activeLoans++;
      overdueLoans++;
    }
    if (s.status !== 'INACTIVE' && s.outstandingBalance > 0) {
      totalOutstanding += s.outstandingBalance;
    }
  }

  const activePayments = state.payments.filter((p) => p.status === 'ACTIVE');
  const todayCollection = activePayments
    .filter((p) => p.paymentDate === todayStr)
    .reduce((sum, p) => sum + p.amount, 0);

  const monthCollection = activePayments
    .filter((p) => p.paymentDate.startsWith(monthPrefix))
    .reduce((sum, p) => sum + p.amount, 0);

  const todayDueRows: DashboardMetrics['todayDueRows'] = [];
  let todayExpected = 0;
  let todayPending = 0;

  for (const summary of loanSummaries) {
    if (summary.status === 'INACTIVE') continue;
    const customer = customerMap.get(summary.loan.customerId);
    if (!customer) continue;
    const todayInst = summary.installments.find((ci) => ci.installment.dueDate === todayStr);
    if (todayInst) {
      todayExpected += todayInst.installment.expectedAmount;
      todayPending += todayInst.pending;
      todayDueRows.push({
        customer,
        loan: summary.loan,
        computed: todayInst,
        loanSummary: summary,
      });
    }
  }

  todayDueRows.sort((a, b) => a.customer.customerNo.localeCompare(b.customer.customerNo));

  return {
    totalCustomers: state.customers.length,
    activeLoans,
    completedLoans,
    overdueLoans,
    todayCollection,
    monthCollection,
    totalOutstanding,
    todayExpected,
    todayPending,
    todayDueRows,
  };
}
