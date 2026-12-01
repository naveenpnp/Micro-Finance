import type {
  AuditAction,
  AuditLogEntry,
  CollectionType,
  Customer,
  Installment,
  LedgerDatabaseState,
  Loan,
  Payment,
  RouteArea,
  Weekday,
} from '../types/ledger';
import {
  assertNonNegativeInt,
  assertPositiveInt,
  formatCustomerNo,
  generateSchedule,
  getTodayISO,
} from '../engine/calculations';
import { generateUUID } from '../engine/cryptoBackup';
import { createEmptyDatabaseState, createSeededDemoDatabaseState } from '../engine/demoData';

const DB_NAME = 'MicroFinanceLedgerIndexedDB';
const DB_VERSION = 1;
const STORE_NAME = 'user_ledgers';

export const LOCAL_OFFLINE_USER_ID = 'local-offline';

/**
 * Opens the local IndexedDB database.
 * Each userId is stored under its own isolated key so switching Google accounts
 * never exposes another user's records.
 */
function openIDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'userId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

// Fallback in-memory map for headless/Node test environments without IndexedDB
const memoryFallbackStore = new Map<string, LedgerDatabaseState>();

export async function loadUserDatabase(
  userId: string,
  options?: { seedDemoIfEmpty?: boolean }
): Promise<{ state: LedgerDatabaseState; isNewUser: boolean }> {
  try {
    const db = await openIDB();
    const record = await new Promise<LedgerDatabaseState | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(userId);
      req.onsuccess = () => resolve(req.result as LedgerDatabaseState | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();

    if (record) {
      return { state: record, isNewUser: false };
    }
    const fresh = options?.seedDemoIfEmpty
      ? createSeededDemoDatabaseState(userId)
      : createEmptyDatabaseState(userId);
    await saveUserDatabase(fresh);
    return { state: fresh, isNewUser: true };
  } catch {
    const existing = memoryFallbackStore.get(userId);
    if (existing) return { state: existing, isNewUser: false };
    const fresh = options?.seedDemoIfEmpty
      ? createSeededDemoDatabaseState(userId)
      : createEmptyDatabaseState(userId);
    memoryFallbackStore.set(userId, fresh);
    return { state: fresh, isNewUser: true };
  }
}

export async function saveUserDatabase(state: LedgerDatabaseState): Promise<void> {
  try {
    const db = await openIDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(state);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    memoryFallbackStore.set(state.userId, state);
  }
}

export function clearMemoryFallbackForTests(): void {
  memoryFallbackStore.clear();
}

function appendAudit(
  state: LedgerDatabaseState,
  action: AuditAction,
  entityType: AuditLogEntry['entityType'],
  entityId: string,
  summary: string,
  details?: Record<string, unknown>
): AuditLogEntry[] {
  const entry: AuditLogEntry = {
    id: generateUUID(),
    timestamp: new Date().toISOString(),
    action,
    entityType,
    entityId,
    summary,
    details,
  };
  return [entry, ...state.auditLogs];
}

function bumpPendingChanges(state: LedgerDatabaseState): LedgerDatabaseState['settings'] {
  const nextCount = (state.settings.pendingChangesCount || 0) + 1;
  return {
    ...state.settings,
    pendingChangesCount: nextCount,
    backupStatus:
      state.settings.driveConnected && state.settings.backupStatus !== 'NEEDS_PERMISSION'
        ? 'PENDING'
        : state.settings.backupStatus,
  };
}

/**
 * Adds a customer + their initial loan + generated schedule atomically.
 * Customer number is sequential ("001", "002"...) and NEVER reused.
 */
export function addCustomerWithLoan(
  state: LedgerDatabaseState,
  input: {
    name: string;
    mobile: string;
    place: string;
    notes: string;
    repaymentAmount: number;
    upfrontDeduction: number;
    collectionType: CollectionType;
    installmentAmount: number;
    startDate: string;
    weekday?: Weekday;
    routeId?: string;
  }
): { nextState: LedgerDatabaseState; customer: Customer; loan: Loan } {
  const trimmedName = input.name.trim();
  const trimmedMobile = input.mobile.trim();
  if (!trimmedName) throw new Error('Customer name is required.');
  if (!trimmedMobile) throw new Error('Mobile number is required.');

  assertPositiveInt(input.repaymentAmount, 'Repayment amount');
  assertNonNegativeInt(input.upfrontDeduction, 'Upfront deduction');
  assertPositiveInt(input.installmentAmount, 'Installment amount');

  const schedule = generateSchedule({
    repaymentAmount: input.repaymentAmount,
    collectionType: input.collectionType,
    installmentAmount: input.installmentAmount,
    startDate: input.startDate,
    weekday: input.weekday,
  });

  const nowIso = new Date().toISOString();
  const customerNo = formatCustomerNo(state.nextCustomerSeq);
  const customerId = generateUUID();
  const loanId = generateUUID();

  const customer: Customer = {
    id: customerId,
    customerNo,
    name: trimmedName,
    mobile: trimmedMobile,
    place: input.place.trim(),
    notes: input.notes.trim(),
    routeId: input.collectionType === 'WEEKLY' ? input.routeId : undefined,
    weekday: input.collectionType === 'WEEKLY' ? input.weekday : undefined,
    isInactive: false,
    revision: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const loan: Loan = {
    id: loanId,
    customerId,
    repaymentAmount: input.repaymentAmount,
    upfrontDeduction: input.upfrontDeduction,
    collectionType: input.collectionType,
    installmentAmount: input.installmentAmount,
    startDate: input.startDate,
    endDate: schedule.endDate,
    totalInstallments: schedule.totalInstallments,
    lastInstallmentAmount: schedule.lastInstallmentAmount,
    weekday: input.collectionType === 'WEEKLY' ? input.weekday : undefined,
    routeId: input.collectionType === 'WEEKLY' ? input.routeId : undefined,
    revision: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const newInstallments: Installment[] = schedule.installments.map((s) => ({
    id: generateUUID(),
    loanId,
    customerId,
    serialNo: s.serialNo,
    dueDate: s.dueDate,
    expectedAmount: s.expectedAmount,
  }));

  const nextState: LedgerDatabaseState = {
    ...state,
    nextCustomerSeq: state.nextCustomerSeq + 1,
    customers: [...state.customers, customer],
    loans: [...state.loans, loan],
    installments: [...state.installments, ...newInstallments],
    auditLogs: appendAudit(
      state,
      'CUSTOMER_CREATE',
      'CUSTOMER',
      customerId,
      `Created #${customerNo} ${trimmedName} (${input.collectionType}, ₹${input.repaymentAmount.toLocaleString('en-IN')} / ${schedule.totalInstallments} inst.)`,
      { customerNo, loanId, repaymentAmount: input.repaymentAmount, upfrontDeduction: input.upfrontDeduction }
    ),
    settings: bumpPendingChanges(state),
  };

  return { nextState, customer, loan };
}

/**
 * Updates editable customer profile details (bumps revision).
 * Customer number is immutable and never changed.
 */
export function updateCustomerProfile(
  state: LedgerDatabaseState,
  customerId: string,
  updates: {
    name: string;
    mobile: string;
    place: string;
    notes: string;
    routeId?: string;
    weekday?: Weekday;
  }
): LedgerDatabaseState {
  const nowIso = new Date().toISOString();
  const target = state.customers.find((c) => c.id === customerId);
  if (!target) throw new Error('Customer not found.');

  const customers = state.customers.map((c) =>
    c.id === customerId
      ? {
          ...c,
          name: updates.name.trim(),
          mobile: updates.mobile.trim(),
          place: updates.place.trim(),
          notes: updates.notes.trim(),
          routeId: updates.routeId,
          weekday: updates.weekday,
          revision: c.revision + 1,
          updatedAt: nowIso,
        }
      : c
  );

  // Sync routeId onto weekly loans for this customer if changed
  const loans = state.loans.map((l) =>
    l.customerId === customerId && l.collectionType === 'WEEKLY' && updates.routeId !== undefined
      ? { ...l, routeId: updates.routeId, revision: l.revision + 1, updatedAt: nowIso }
      : l
  );

  return {
    ...state,
    customers,
    loans,
    auditLogs: appendAudit(
      state,
      'CUSTOMER_UPDATE',
      'CUSTOMER',
      customerId,
      `Updated customer #${target.customerNo} (${updates.name.trim()})`
    ),
    settings: bumpPendingChanges(state),
  };
}

/**
 * Marks a customer INACTIVE or reactivates them.
 * Financial history is NEVER hard-deleted and customerNo is NEVER reused.
 */
export function toggleCustomerInactive(
  state: LedgerDatabaseState,
  customerId: string,
  makeInactive: boolean
): LedgerDatabaseState {
  const target = state.customers.find((c) => c.id === customerId);
  if (!target) throw new Error('Customer not found.');
  const nowIso = new Date().toISOString();

  const customers = state.customers.map((c) =>
    c.id === customerId
      ? { ...c, isInactive: makeInactive, revision: c.revision + 1, updatedAt: nowIso }
      : c
  );

  return {
    ...state,
    customers,
    auditLogs: appendAudit(
      state,
      makeInactive ? 'CUSTOMER_INACTIVATE' : 'CUSTOMER_REACTIVATE',
      'CUSTOMER',
      customerId,
      `${makeInactive ? 'Marked inactive' : 'Reactivated'} #${target.customerNo} ${target.name} (history preserved)`
    ),
    settings: bumpPendingChanges(state),
  };
}

/**
 * Permanently deletes a customer and their loans/installments/payments after Private PIN verification.
 * Preserves nextCustomerSeq so customer numbers are never reused, and logs an audit entry.
 */
export function deleteCustomerPermanent(
  state: LedgerDatabaseState,
  customerId: string
): LedgerDatabaseState {
  const target = state.customers.find((c) => c.id === customerId);
  if (!target) throw new Error('Customer not found.');

  const customers = state.customers.filter((c) => c.id !== customerId);
  const loans = state.loans.filter((l) => l.customerId !== customerId);
  const installments = state.installments.filter((i) => i.customerId !== customerId);
  const payments = state.payments.filter((p) => p.customerId !== customerId);

  return {
    ...state,
    customers,
    loans,
    installments,
    payments,
    auditLogs: appendAudit(
      state,
      'CUSTOMER_DELETE',
      'CUSTOMER',
      customerId,
      `Deleted customer #${target.customerNo} ${target.name} (authorized with Private PIN)`,
      { customerNo: target.customerNo, name: target.name }
    ),
    settings: bumpPendingChanges(state),
  };
}

/**
 * APPEND-ONLY payment entry. Never modifies or deletes prior payments.
 * Multiple partial payments against one installment are allowed.
 */
export function recordPayment(
  state: LedgerDatabaseState,
  input: {
    loanId: string;
    customerId: string;
    installmentId?: string;
    serialNo?: number;
    amount: number;
    paymentDate?: string;
    remark?: string;
    replacesPaymentId?: string;
  }
): { nextState: LedgerDatabaseState; payment: Payment } {
  assertNonNegativeInt(input.amount, 'Payment amount');
  const loan = state.loans.find((l) => l.id === input.loanId);
  if (!loan) throw new Error('Loan not found.');
  const customer = state.customers.find((c) => c.id === input.customerId);
  if (!customer) throw new Error('Customer not found.');

  const nowIso = new Date().toISOString();
  const payment: Payment = {
    id: generateUUID(),
    loanId: input.loanId,
    customerId: input.customerId,
    installmentId: input.installmentId,
    serialNo: input.serialNo,
    amount: input.amount,
    paymentDate: input.paymentDate || getTodayISO(),
    remark: (input.remark || '').trim(),
    status: 'ACTIVE',
    replacesPaymentId: input.replacesPaymentId,
    createdAt: nowIso,
  };

  const replaceText = input.replacesPaymentId ? ' (replacement for voided entry)' : '';
  const nextState: LedgerDatabaseState = {
    ...state,
    payments: [...state.payments, payment],
    auditLogs: appendAudit(
      state,
      'PAYMENT_CREATE',
      'PAYMENT',
      payment.id,
      `Recorded ₹${input.amount.toLocaleString('en-IN')} for #${customer.customerNo} ${customer.name}${
        input.serialNo ? ` (Day #${input.serialNo})` : ''
      }${replaceText}`,
      {
        paymentId: payment.id,
        loanId: input.loanId,
        amount: input.amount,
        paymentDate: payment.paymentDate,
        replacesPaymentId: input.replacesPaymentId,
      }
    ),
    settings: bumpPendingChanges(state),
  };

  return { nextState, payment };
}

/**
 * VOIDS an existing ACTIVE payment with a mandatory reason and timestamp.
 * Never deletes the payment; preserves original date & UUID in immutable history.
 */
export function voidPayment(
  state: LedgerDatabaseState,
  paymentId: string,
  reason: string
): LedgerDatabaseState {
  const trimmedReason = reason.trim();
  if (!trimmedReason) {
    throw new Error('A reason is required to void a payment.');
  }
  const target = state.payments.find((p) => p.id === paymentId);
  if (!target) throw new Error('Payment not found.');
  if (target.status === 'VOIDED') throw new Error('Payment is already voided.');

  const customer = state.customers.find((c) => c.id === target.customerId);
  const nowIso = new Date().toISOString();

  const payments = state.payments.map((p) =>
    p.id === paymentId
      ? {
          ...p,
          status: 'VOIDED' as const,
          voidReason: trimmedReason,
          voidedAt: nowIso,
        }
      : p
  );

  return {
    ...state,
    payments,
    auditLogs: appendAudit(
      state,
      'PAYMENT_VOID',
      'PAYMENT',
      paymentId,
      `Voided ₹${target.amount.toLocaleString('en-IN')} for #${customer?.customerNo ?? '???'} ${
        customer?.name ?? ''
      } — Reason: ${trimmedReason}`,
      { paymentId, amount: target.amount, reason: trimmedReason, originalDate: target.paymentDate }
    ),
    settings: bumpPendingChanges(state),
  };
}

/**
 * Restores a voided payment back to ACTIVE (logged in audit trail).
 */
export function restoreVoidedPayment(
  state: LedgerDatabaseState,
  paymentId: string
): LedgerDatabaseState {
  const target = state.payments.find((p) => p.id === paymentId);
  if (!target) throw new Error('Payment not found.');
  if (target.status !== 'VOIDED') throw new Error('Only voided payments can be restored.');

  const customer = state.customers.find((c) => c.id === target.customerId);
  const payments = state.payments.map((p) =>
    p.id === paymentId
      ? {
          ...p,
          status: 'ACTIVE' as const,
          voidReason: undefined,
          voidedAt: undefined,
        }
      : p
  );

  return {
    ...state,
    payments,
    auditLogs: appendAudit(
      state,
      'PAYMENT_RESTORE',
      'PAYMENT',
      paymentId,
      `Restored voided payment ₹${target.amount.toLocaleString('en-IN')} for #${customer?.customerNo ?? '???'}`
    ),
    settings: bumpPendingChanges(state),
  };
}

/** Route / Area CRUD for Weekly Collections */
export function addRouteArea(
  state: LedgerDatabaseState,
  name: string,
  area: string
): { nextState: LedgerDatabaseState; route: RouteArea } {
  const trimmedName = name.trim();
  if (!trimmedName) throw new Error('Route name is required.');
  const nowIso = new Date().toISOString();
  const route: RouteArea = {
    id: generateUUID(),
    name: trimmedName,
    area: area.trim(),
    revision: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  return {
    route,
    nextState: {
      ...state,
      routes: [...state.routes, route],
      auditLogs: appendAudit(state, 'ROUTE_CREATE', 'ROUTE', route.id, `Added route "${trimmedName}"`),
      settings: bumpPendingChanges(state),
    },
  };
}

export function updateRouteArea(
  state: LedgerDatabaseState,
  routeId: string,
  name: string,
  area: string
): LedgerDatabaseState {
  const trimmedName = name.trim();
  if (!trimmedName) throw new Error('Route name is required.');
  const nowIso = new Date().toISOString();
  return {
    ...state,
    routes: state.routes.map((r) =>
      r.id === routeId
        ? { ...r, name: trimmedName, area: area.trim(), revision: r.revision + 1, updatedAt: nowIso }
        : r
    ),
    auditLogs: appendAudit(state, 'ROUTE_UPDATE', 'ROUTE', routeId, `Updated route "${trimmedName}"`),
    settings: bumpPendingChanges(state),
  };
}

export function deleteRouteArea(state: LedgerDatabaseState, routeId: string): LedgerDatabaseState {
  const target = state.routes.find((r) => r.id === routeId);
  const nowIso = new Date().toISOString();
  return {
    ...state,
    routes: state.routes.filter((r) => r.id !== routeId),
    // Unassign deleted route cleanly without deleting customers
    customers: state.customers.map((c) =>
      c.routeId === routeId ? { ...c, routeId: undefined, revision: c.revision + 1, updatedAt: nowIso } : c
    ),
    loans: state.loans.map((l) =>
      l.routeId === routeId ? { ...l, routeId: undefined, revision: l.revision + 1, updatedAt: nowIso } : l
    ),
    auditLogs: appendAudit(
      state,
      'ROUTE_DELETE',
      'ROUTE',
      routeId,
      `Deleted route "${target?.name ?? routeId}"`
    ),
    settings: bumpPendingChanges(state),
  };
}

/**
 * Deletes ONLY clearly marked [Demo] customers and their loans/installments/payments.
 * Preserves nextCustomerSeq so real customer numbers are never reused.
 */
export function deleteAllDemoCustomers(state: LedgerDatabaseState): LedgerDatabaseState {
  const demoCustomerIds = new Set(state.customers.filter((c) => c.isDemo).map((c) => c.id));
  if (demoCustomerIds.size === 0) return state;

  const customers = state.customers.filter((c) => !demoCustomerIds.has(c.id));
  const loans = state.loans.filter((l) => !demoCustomerIds.has(l.customerId));
  const installments = state.installments.filter((i) => !demoCustomerIds.has(i.customerId));
  const payments = state.payments.filter((p) => !demoCustomerIds.has(p.customerId));

  // If no real customers exist yet, allow clean numbering from 001; otherwise never reuse!
  const nextSeq = customers.length === 0 ? 1 : state.nextCustomerSeq;

  return {
    ...state,
    nextCustomerSeq: nextSeq,
    customers,
    loans,
    installments,
    payments,
    auditLogs: appendAudit(
      state,
      'DEMO_DELETE',
      'CUSTOMER',
      'demo-cleanup',
      `Removed ${demoCustomerIds.size} demo account(s)`
    ),
    settings: bumpPendingChanges(state),
  };
}
