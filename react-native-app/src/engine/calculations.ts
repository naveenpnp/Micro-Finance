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

export function formatCustomerNo(num: number): string {
  return String(Math.max(1, Math.trunc(num))).padStart(3, '0');
}

export function formatRupees(amount: number): string {
  const n = Math.trunc(amount);
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n).toString();
  if (abs.length <= 3) return `${sign}₹ ${abs}`;
  const lastThree = abs.slice(-3);
  const other = abs.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${sign}₹ ${other},${lastThree}`;
}

export function assertPositiveInt(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${label} must be a positive whole number in rupees.`);
  }
  return value;
}

export function assertNonNegativeInt(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${label} must be a non-negative whole number in rupees.`);
  }
  return value;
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
  if (!match) throw new Error(`Invalid ISO date: ${iso}`);
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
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

export function addDaysISO(iso: string, deltaDays: number): string {
  const { year, month, day } = parseISODate(iso);
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return toISODate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function addMonthsClampedISO(startISO: string, monthsToAdd: number): string {
  const { year, month, day } = parseISODate(startISO);
  const totalMonths = year * 12 + (month - 1) + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const maxDay = daysInMonth(targetYear, targetMonth);
  const clampedDay = Math.min(day, maxDay);
  return toISODate(targetYear, targetMonth, clampedDay);
}

export function getISOWeekday(iso: string): Weekday {
  const { year, month, day } = parseISODate(iso);
  const jsDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return (jsDay === 0 ? 7 : jsDay) as Weekday;
}

export function getFirstWeekdayOnOrAfter(startISO: string, targetWeekday: Weekday): string {
  const currentWeekday = getISOWeekday(startISO);
  const offset = (targetWeekday - currentWeekday + 7) % 7;
  return addDaysISO(startISO, offset);
}

export function getWeekStartMonday(iso: string): string {
  const wd = getISOWeekday(iso);
  return addDaysISO(iso, -(wd - 1));
}

export function getWeekDates(mondayISO: string): Array<{ weekday: Weekday; dateISO: string }> {
  const result: Array<{ weekday: Weekday; dateISO: string }> = [];
  for (let i = 0; i < 7; i++) {
    result.push({
      weekday: (i + 1) as Weekday,
      dateISO: addDaysISO(mondayISO, i),
    });
  }
  return result;
}

export function formatDisplayDate(iso: string): string {
  if (!iso) return '-';
  try {
    const { year, month, day } = parseISODate(iso);
    return `${String(day).padStart(2, '0')}-${String(month).padStart(2, '0')}-${year}`;
  } catch {
    return iso;
  }
}

export function formatShortDate(iso: string): string {
  if (!iso) return '-';
  try {
    const { month, day } = parseISODate(iso);
    return `${String(day).padStart(2, '0')} ${MONTH_LABELS[month - 1]}`;
  } catch {
    return iso;
  }
}

export function formatLongDate(iso: string): string {
  try {
    const { year, month, day } = parseISODate(iso);
    const wd = WEEKDAY_LABELS[getISOWeekday(iso)].short;
    return `${wd}, ${String(day).padStart(2, '0')} ${MONTH_LABELS[month - 1]} ${year}`;
  } catch {
    return iso;
  }
}

/**
 * Generates integer-exact repayment schedule.
 * Last installment is automatically adjusted so the sum equals repaymentAmount exactly.
 */
export function generateSchedule(params: {
  repaymentAmount: number;
  installmentAmount: number;
  collectionType: CollectionType;
  startDate: string;
  weeklyWeekday?: Weekday;
}): SchedulePreview {
  const repayment = assertPositiveInt(params.repaymentAmount, 'Repayment amount');
  const installmentAmt = assertPositiveInt(params.installmentAmount, 'Installment amount');

  const count = Math.ceil(repayment / installmentAmt);
  const installments: SchedulePreview['installments'] = [];

  const firstWeeklyDate =
    params.collectionType === 'WEEKLY'
      ? getFirstWeekdayOnOrAfter(
          params.startDate,
          params.weeklyWeekday ?? getISOWeekday(params.startDate)
        )
      : params.startDate;

  let remaining = repayment;

  for (let i = 0; i < count; i++) {
    const serialNo = i + 1;
    let dueDate: string;

    if (params.collectionType === 'DAILY') {
      dueDate = addDaysISO(params.startDate, i);
    } else if (params.collectionType === 'WEEKLY') {
      dueDate = addDaysISO(firstWeeklyDate, i * 7);
    } else {
      dueDate = addMonthsClampedISO(params.startDate, i);
    }

    const expectedAmount = i === count - 1 ? remaining : Math.min(installmentAmt, remaining);
    remaining -= expectedAmount;

    installments.push({
      serialNo,
      dueDate,
      expectedAmount,
    });
  }

  return {
    totalInstallments: count,
    firstDates: installments.slice(0, 4).map((item) => item.dueDate),
    endDate: installments[installments.length - 1].dueDate,
    regularInstallmentAmount: installmentAmt,
    lastInstallmentAmount: installments[installments.length - 1].expectedAmount,
    installments,
  };
}

/**
 * Computes live loan summary from active (non-voided) payments only.
 * Outstanding balance is NEVER stored — always repaymentAmount - sum(activePayments).
 */
export function computeLoanSummary(
  loan: Loan,
  loanInstallments: Installment[],
  loanPayments: Payment[],
  customer: Customer | undefined,
  todayISO: string = getTodayISO()
): ComputedLoanSummary {
  const sortedInstallments = [...loanInstallments].sort((a, b) => a.serialNo - b.serialNo);
  const paymentsByInstallment = new Map<string, Payment[]>();

  let totalCollected = 0;
  for (const p of loanPayments) {
    if (p.status === 'ACTIVE') {
      totalCollected += Math.trunc(p.amount);
    }
    const existing = paymentsByInstallment.get(p.installmentId);
    if (existing) {
      existing.push(p);
    } else {
      paymentsByInstallment.set(p.installmentId, [p]);
    }
  }

  const outstandingBalance = Math.max(0, Math.trunc(loan.repaymentAmount) - totalCollected);

  let paidCount = 0;
  let partialCount = 0;
  let missedCount = 0;
  let pendingCount = 0;

  const computedInstallments: ComputedInstallment[] = sortedInstallments.map((inst) => {
    const instPayments = (paymentsByInstallment.get(inst.id) ?? []).sort((a, b) =>
      a.recordedAt.localeCompare(b.recordedAt)
    );
    const activePayments = instPayments.filter((p) => p.status === 'ACTIVE');
    const voidedPayments = instPayments.filter((p) => p.status === 'VOIDED');
    const receivedAmount = activePayments.reduce((sum, p) => sum + Math.trunc(p.amount), 0);
    const pendingAmount = Math.max(0, inst.expectedAmount - receivedAmount);

    let status: InstallmentStatus;
    if (receivedAmount >= inst.expectedAmount) {
      status = 'PAID';
      paidCount++;
    } else if (receivedAmount > 0) {
      status = 'PARTIAL';
      partialCount++;
    } else if (inst.dueDate < todayISO) {
      status = 'MISSED';
      missedCount++;
    } else {
      status = 'PENDING';
      pendingCount++;
    }

    return {
      installment: inst,
      receivedAmount,
      pendingAmount,
      status,
      activePayments,
      voidedPayments,
    };
  });

  let accountStatus: AccountStatus;
  if (customer?.isInactive) {
    accountStatus = 'INACTIVE';
  } else if (outstandingBalance === 0) {
    accountStatus = 'COMPLETED';
  } else if (missedCount > 0 || (partialCount > 0 && sortedInstallments.some((i) => i.dueDate < todayISO))) {
    accountStatus = 'OVERDUE';
  } else {
    accountStatus = 'ACTIVE';
  }

  return {
    loan,
    repaymentAmount: loan.repaymentAmount,
    totalCollected,
    outstandingBalance,
    paidCount,
    partialCount,
    missedCount,
    pendingCount,
    accountStatus,
    computedInstallments,
  };
}

/**
 * Builds Tamil notebook ledger rows: 100 numbered rows by default (1-33, 34-66, 67-100),
 * or more if the schedule exceeds 100 installments.
 */
export function buildNotebookLedgerRows(summary: ComputedLoanSummary): NotebookLedgerRow[] {
  const rowCount = Math.max(100, summary.computedInstallments.length);
  const rows: NotebookLedgerRow[] = [];
  let runningBalance = Math.trunc(summary.repaymentAmount);

  for (let i = 0; i < rowCount; i++) {
    const serialNo = i + 1;
    const comp = summary.computedInstallments[i];
    if (!comp) {
      rows.push({
        serialNo,
        dueDate: null,
        expectedAmount: null,
        receivedAmount: null,
        balanceAfter: null,
        status: 'EMPTY',
        installmentId: null,
      });
      continue;
    }

    const hasPayment = comp.activePayments.length > 0;
    if (hasPayment) {
      runningBalance = Math.max(0, runningBalance - comp.receivedAmount);
    }

    rows.push({
      serialNo,
      dueDate: comp.installment.dueDate,
      expectedAmount: comp.installment.expectedAmount,
      receivedAmount: hasPayment ? comp.receivedAmount : null,
      balanceAfter: hasPayment || comp.status === 'MISSED' ? runningBalance : null,
      status: comp.status,
      installmentId: comp.installment.id,
      computed: comp,
    });
  }

  return rows;
}

export interface DashboardMetrics {
  totalCustomers: number;
  activeLoans: number;
  completedLoans: number;
  overdueLoans: number;
  todayCollected: number;
  todayExpected: number;
  todayPending: number;
  thisMonthCollected: number;
  totalOutstanding: number;
  todayDueItems: Array<{
    customer: Customer;
    loan: Loan;
    computed: ComputedInstallment;
  }>;
}

export function computeDashboardMetrics(
  state: LedgerDatabaseState,
  todayISO: string = getTodayISO()
): DashboardMetrics {
  const currentMonthPrefix = todayISO.slice(0, 7);
  const customerMap = new Map<string, Customer>();
  for (const c of state.customers) {
    customerMap.set(c.id, c);
  }

  let activeLoans = 0;
  let completedLoans = 0;
  let overdueLoans = 0;
  let totalOutstanding = 0;
  let todayExpected = 0;
  let todayPending = 0;

  const todayDueItems: DashboardMetrics['todayDueItems'] = [];

  for (const loan of state.loans) {
    const customer = customerMap.get(loan.customerId);
    const loanInstallments = state.installments.filter((i) => i.loanId === loan.id);
    const loanPayments = state.payments.filter((p) => p.loanId === loan.id);
    const summary = computeLoanSummary(loan, loanInstallments, loanPayments, customer, todayISO);

    if (summary.accountStatus === 'COMPLETED') {
      completedLoans++;
    } else if (summary.accountStatus === 'OVERDUE') {
      activeLoans++;
      overdueLoans++;
    } else if (summary.accountStatus === 'ACTIVE') {
      activeLoans++;
    }

    if (!customer?.isInactive) {
      totalOutstanding += summary.outstandingBalance;
    }

    if (customer && !customer.isInactive) {
      const todayComp = summary.computedInstallments.find((ci) => ci.installment.dueDate === todayISO);
      if (todayComp) {
        todayExpected += todayComp.installment.expectedAmount;
        todayPending += todayComp.pendingAmount;
        todayDueItems.push({ customer, loan, computed: todayComp });
      }
    }
  }

  let todayCollected = 0;
  let thisMonthCollected = 0;
  for (const p of state.payments) {
    if (p.status !== 'ACTIVE') continue;
    if (p.paymentDate === todayISO) {
      todayCollected += Math.trunc(p.amount);
    }
    if (p.paymentDate.startsWith(currentMonthPrefix)) {
      thisMonthCollected += Math.trunc(p.amount);
    }
  }

  todayDueItems.sort((a, b) => a.customer.customerNo - b.customer.customerNo);

  return {
    totalCustomers: state.customers.length,
    activeLoans,
    completedLoans,
    overdueLoans,
    todayCollected,
    todayExpected,
    todayPending,
    thisMonthCollected,
    totalOutstanding,
    todayDueItems,
  };
}
