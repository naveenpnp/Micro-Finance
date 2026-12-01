export type CollectionType = 'DAILY' | 'WEEKLY' | 'MONTHLY';

/** ISO Weekday: 1 = Mon, 2 = Tue, 3 = Wed, 4 = Thu, 5 = Fri, 6 = Sat, 7 = Sun */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type AccountStatus = 'ACTIVE' | 'COMPLETED' | 'INACTIVE' | 'OVERDUE';

export type InstallmentStatus = 'PAID' | 'PARTIAL' | 'PENDING' | 'MISSED';

export type PaymentStatus = 'ACTIVE' | 'VOIDED';

export type BackupStatus = 'IDLE' | 'SUCCESSFUL' | 'PENDING' | 'FAILED' | 'NEEDS_PERMISSION';

export type AuditAction =
  | 'CUSTOMER_CREATE'
  | 'CUSTOMER_UPDATE'
  | 'CUSTOMER_INACTIVATE'
  | 'CUSTOMER_REACTIVATE'
  | 'CUSTOMER_DELETE'
  | 'DEMO_DELETE'
  | 'LOAN_CREATE'
  | 'PAYMENT_CREATE'
  | 'PAYMENT_VOID'
  | 'PAYMENT_RESTORE'
  | 'ROUTE_CREATE'
  | 'ROUTE_UPDATE'
  | 'ROUTE_DELETE'
  | 'BACKUP_UPLOAD'
  | 'BACKUP_RESTORE'
  | 'ACCOUNT_CHANGE'
  | 'PIN_CHANGE';

export interface RouteArea {
  id: string;
  name: string;
  area: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  /** Sequential immutable code: "001", "002", ... never reused */
  customerNo: string;
  name: string;
  mobile: string;
  place: string;
  notes: string;
  /** Optional default route for weekly customers */
  routeId?: string;
  /** Optional default weekday (1=Mon..7=Sun) for weekly customers */
  weekday?: Weekday;
  /** Explicit inactivation flag; financial history is never hard-deleted */
  isInactive: boolean;
  isDemo?: boolean;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface Loan {
  id: string;
  customerId: string;
  /** Exact integer rupees — NO floating point */
  repaymentAmount: number;
  /** Stored separately; never assumed to be interest */
  upfrontDeduction: number;
  collectionType: CollectionType;
  /** Standard installment in exact integer rupees */
  installmentAmount: number;
  /** YYYY-MM-DD */
  startDate: string;
  /** End date YYYY-MM-DD computed from schedule */
  endDate: string;
  totalInstallments: number;
  /** Adjusted final installment so sum(installments) === repaymentAmount */
  lastInstallmentAmount: number;
  /** For WEEKLY loans: 1=Mon..7=Sun */
  weekday?: Weekday;
  /** For WEEKLY loans: route/area ID */
  routeId?: string;
  isInactive?: boolean;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface Installment {
  id: string;
  loanId: string;
  customerId: string;
  serialNo: number;
  /** YYYY-MM-DD */
  dueDate: string;
  /** Exact integer rupees */
  expectedAmount: number;
}

export interface Payment {
  id: string;
  loanId: string;
  customerId: string;
  installmentId?: string;
  serialNo?: number;
  /** Exact integer rupees received */
  amount: number;
  /** Original payment date YYYY-MM-DD (immutable) */
  paymentDate: string;
  remark: string;
  status: PaymentStatus;
  voidReason?: string;
  voidedAt?: string;
  /** When correcting a voided payment, links to the voided payment UUID */
  replacesPaymentId?: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  action: AuditAction;
  entityType: 'CUSTOMER' | 'LOAN' | 'PAYMENT' | 'ROUTE' | 'BACKUP' | 'ACCOUNT' | 'SECURITY';
  entityId: string;
  summary: string;
  details?: Record<string, unknown>;
}

export interface UserSecuritySettings {
  pinHash?: string;
  pinSalt?: string;
  passwordHash?: string;
  passwordSalt?: string;
  appLockEnabled: boolean;
  biometricEnabled: boolean;
  accountHolderName?: string;
  businessName?: string;
  email?: string;
  accountSetupComplete?: boolean;
  mobileNumber: string;
  autoBackupEnabled: boolean;
  driveConnected: boolean;
  backupPassphraseSalt?: string;
  backupStatus: BackupStatus;
  lastBackupAt?: string;
  lastBackupError?: string;
  pendingChangesCount: number;
  lastBackedUpChangeCount: number;
}

export interface LedgerDatabaseState {
  schemaVersion: number;
  userId: string;
  nextCustomerSeq: number;
  routes: RouteArea[];
  customers: Customer[];
  loans: Loan[];
  installments: Installment[];
  payments: Payment[];
  auditLogs: AuditLogEntry[];
  settings: UserSecuritySettings;
}

export interface SchedulePreview {
  totalInstallments: number;
  firstDates: string[];
  endDate: string;
  lastInstallmentAmount: number;
  installments: Array<{
    serialNo: number;
    dueDate: string;
    expectedAmount: number;
  }>;
}

export interface ComputedInstallment {
  installment: Installment;
  received: number;
  pending: number;
  status: InstallmentStatus;
  activePayments: Payment[];
  voidedPayments: Payment[];
}

export interface ComputedLoanSummary {
  loan: Loan;
  totalCollected: number;
  /** ALWAYS dynamically computed: repaymentAmount - sum(activePayments) */
  outstandingBalance: number;
  status: AccountStatus;
  paidCount: number;
  partialCount: number;
  missedCount: number;
  pendingCount: number;
  installments: ComputedInstallment[];
}

export interface NotebookLedgerRow {
  serialNo: number;
  installmentId?: string;
  dueDate?: string;
  expectedAmount?: number;
  received: number;
  runningBalance: number | null;
  status: InstallmentStatus | 'EMPTY';
  activePayments: Payment[];
  voidedPayments: Payment[];
}

export interface BackupHeader {
  format: 'micro-finance-ledger-v1';
  version: 1;
  userId: string;
  createdAt: string;
}

export interface BackupEnvelope {
  header: BackupHeader;
  saltB64: string;
  ivB64: string;
  iterations: number;
  ciphertextB64: string;
  sha256Hex: string;
}

export interface DriveBackupVersion {
  id: string;
  name: string;
  size: number;
  createdTime: string;
  sha256?: string;
}

export interface BackupValidationResult {
  valid: boolean;
  errors: string[];
}

export interface MergeConflict {
  entityType: 'CUSTOMER' | 'LOAN' | 'ROUTE' | 'PAYMENT';
  id: string;
  reason: string;
}

export interface BackupMergeResult {
  mergedState: LedgerDatabaseState;
  summary: {
    added: number;
    updated: number;
    skipped: number;
    voidsApplied: number;
    conflicts: MergeConflict[];
  };
}
