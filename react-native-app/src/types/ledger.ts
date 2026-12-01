export type CollectionType = 'DAILY' | 'WEEKLY' | 'MONTHLY';

/** ISO Weekday: 1 = Mon, 2 = Tue, 3 = Wed, 4 = Thu, 5 = Fri, 6 = Sat, 7 = Sun */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type AccountStatus = 'ACTIVE' | 'COMPLETED' | 'INACTIVE' | 'OVERDUE';

export type InstallmentStatus = 'PAID' | 'PARTIAL' | 'PENDING' | 'MISSED';

export type PaymentStatus = 'ACTIVE' | 'VOIDED';

export interface RouteArea {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  customerNo: number;
  customerNoFormatted: string; // e.g., "001"
  name: string;
  mobile: string;
  place: string;
  notes: string;
  isInactive: boolean;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Loan {
  id: string;
  customerId: string;
  repaymentAmount: number; // integer rupees
  upfrontDeduction: number; // integer rupees stored separately
  collectionType: CollectionType;
  installmentAmount: number; // integer rupees
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  totalInstallments: number;
  lastInstallmentAmount: number;
  weeklyWeekday?: Weekday;
  routeId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Installment {
  id: string;
  loanId: string;
  serialNo: number; // 1..N
  dueDate: string; // YYYY-MM-DD
  expectedAmount: number; // integer rupees
}

/** Append-only immutable payment record. Never edited or deleted — voided with reason + replaced. */
export interface Payment {
  id: string; // UUID
  loanId: string;
  customerId: string;
  installmentId: string;
  installmentSerialNo: number;
  amount: number; // integer rupees >= 0
  paymentDate: string; // YYYY-MM-DD
  recordedAt: string; // ISO timestamp
  remark: string;
  status: PaymentStatus;
  voidReason?: string;
  voidedAt?: string;
  restoredAt?: string;
  replacesPaymentId?: string;
}

export type AuditAction =
  | 'PAYMENT_CREATED'
  | 'PAYMENT_VOIDED'
  | 'PAYMENT_RESTORED'
  | 'CUSTOMER_CREATED'
  | 'CUSTOMER_UPDATED'
  | 'CUSTOMER_STATUS_CHANGED'
  | 'CUSTOMER_DELETED'
  | 'ROUTE_CREATED'
  | 'ROUTE_UPDATED'
  | 'ROUTE_DELETED';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  action: AuditAction;
  entityType: 'PAYMENT' | 'CUSTOMER' | 'LOAN' | 'ROUTE';
  entityId: string;
  summary: string;
  reason?: string;
}

export interface AppSettings {
  accountHolderName?: string;
  businessName: string;
  ownerMobile: string;
  ownerEmail?: string;
  accountSetupComplete?: boolean;
  pinEnabled: boolean;
  pinHash?: string;
  pinSalt?: string;
  biometricEnabled: boolean;
  darkMode: boolean;
}

export interface LedgerDatabaseState {
  schemaVersion: number;
  nextCustomerNo: number;
  customers: Customer[];
  loans: Loan[];
  installments: Installment[];
  payments: Payment[];
  routes: RouteArea[];
  auditLogs: AuditLogEntry[];
  settings: AppSettings;
}

export interface ComputedInstallment {
  installment: Installment;
  receivedAmount: number;
  pendingAmount: number;
  status: InstallmentStatus;
  activePayments: Payment[];
  voidedPayments: Payment[];
}

export interface ComputedLoanSummary {
  loan: Loan;
  repaymentAmount: number;
  totalCollected: number;
  outstandingBalance: number;
  paidCount: number;
  partialCount: number;
  missedCount: number;
  pendingCount: number;
  accountStatus: AccountStatus;
  computedInstallments: ComputedInstallment[];
}

export interface NotebookLedgerRow {
  serialNo: number;
  dueDate: string | null;
  expectedAmount: number | null;
  receivedAmount: number | null;
  balanceAfter: number | null;
  status: InstallmentStatus | 'EMPTY';
  installmentId: string | null;
  computed?: ComputedInstallment;
}

export interface SchedulePreview {
  totalInstallments: number;
  firstDates: string[];
  endDate: string;
  regularInstallmentAmount: number;
  lastInstallmentAmount: number;
  installments: Array<{
    serialNo: number;
    dueDate: string;
    expectedAmount: number;
  }>;
}
