import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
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
  addDaysISO,
  assertNonNegativeInt,
  assertPositiveInt,
  formatCustomerNo,
  generateSchedule,
  getISOWeekday,
  getTodayISO,
} from '../engine/calculations';

const DB_STORAGE_KEY = 'micro_finance_ledger_db_v1';

export function makeId(): string {
  return Crypto.randomUUID();
}

export async function hashPin(pin: string, salt?: string): Promise<{ hash: string; salt: string }> {
  const actualSalt = salt ?? Crypto.randomUUID();
  const digest = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `${actualSalt}:${pin}:micro-finance-pin-v1`
  );
  return { hash: digest, salt: actualSalt };
}

export async function verifyPin(pin: string, expectedHash: string, salt: string): Promise<boolean> {
  const { hash } = await hashPin(pin, salt);
  return hash === expectedHash;
}

export function createEmptyDatabase(): LedgerDatabaseState {
  const now = new Date().toISOString();

  const routes: RouteArea[] = [
    { id: makeId(), name: 'Trichy - Main', createdAt: now, updatedAt: now },
    { id: makeId(), name: 'Trichy - Cantonment', createdAt: now, updatedAt: now },
    { id: makeId(), name: 'Srirangam', createdAt: now, updatedAt: now },
    { id: makeId(), name: 'Thillai Nagar', createdAt: now, updatedAt: now },
  ];

  return {
    schemaVersion: 1,
    nextCustomerNo: 1,
    customers: [],
    loans: [],
    installments: [],
    payments: [],
    routes,
    auditLogs: [],
    settings: {
      businessName: 'Micro Finance',
      ownerMobile: '',
      pinEnabled: false,
      biometricEnabled: false,
      darkMode: true,
    },
  };
}

export async function loadDatabase(): Promise<LedgerDatabaseState> {
  const raw = await AsyncStorage.getItem(DB_STORAGE_KEY);
  if (!raw) {
    const fresh = createEmptyDatabase();
    await saveDatabase(fresh);
    return fresh;
  }
  try {
    const parsed = JSON.parse(raw) as LedgerDatabaseState;
    if (parsed.customers.some((c) => c.isDemo)) {
      const cleaned = deleteAllDemoCustomers(parsed);
      await saveDatabase(cleaned);
      return cleaned;
    }
    return parsed;
  } catch {
    const fresh = createEmptyDatabase();
    await saveDatabase(fresh);
    return fresh;
  }
}

export async function saveDatabase(state: LedgerDatabaseState): Promise<void> {
  await AsyncStorage.setItem(DB_STORAGE_KEY, JSON.stringify(state));
}

function appendAudit(
  state: LedgerDatabaseState,
  action: AuditAction,
  entityType: AuditLogEntry['entityType'],
  entityId: string,
  summary: string,
  reason?: string
): AuditLogEntry[] {
  const entry: AuditLogEntry = {
    id: makeId(),
    timestamp: new Date().toISOString(),
    action,
    entityType,
    entityId,
    summary,
    reason,
  };
  return [entry, ...state.auditLogs];
}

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
    weeklyWeekday?: Weekday;
    routeId?: string;
  }
): LedgerDatabaseState {
  const cleanName = input.name.trim();
  const cleanMobile = input.mobile.trim();
  if (!cleanName) throw new Error('Customer name is required.');
  if (!cleanMobile) throw new Error('Mobile number is required.');

  const repaymentAmount = assertPositiveInt(input.repaymentAmount, 'Repayment amount');
  const upfrontDeduction = assertNonNegativeInt(input.upfrontDeduction, 'Upfront deduction');
  const installmentAmount = assertPositiveInt(input.installmentAmount, 'Installment amount');

  const preview = generateSchedule({
    repaymentAmount,
    installmentAmount,
    collectionType: input.collectionType,
    startDate: input.startDate,
    weeklyWeekday: input.weeklyWeekday,
  });

  const now = new Date().toISOString();
  const customerNo = state.nextCustomerNo;
  const customerNoFormatted = formatCustomerNo(customerNo);
  const customerId = makeId();
  const loanId = makeId();

  const newCustomer: Customer = {
    id: customerId,
    customerNo,
    customerNoFormatted,
    name: cleanName,
    mobile: cleanMobile,
    place: input.place.trim(),
    notes: input.notes.trim(),
    isInactive: false,
    createdAt: now,
    updatedAt: now,
  };

  const newLoan: Loan = {
    id: loanId,
    customerId,
    repaymentAmount,
    upfrontDeduction,
    collectionType: input.collectionType,
    installmentAmount,
    startDate: input.startDate,
    endDate: preview.endDate,
    totalInstallments: preview.totalInstallments,
    lastInstallmentAmount: preview.lastInstallmentAmount,
    weeklyWeekday: input.collectionType === 'WEEKLY' ? input.weeklyWeekday : undefined,
    routeId: input.collectionType === 'WEEKLY' ? input.routeId : undefined,
    createdAt: now,
    updatedAt: now,
  };

  const newInstallments: Installment[] = preview.installments.map((item) => ({
    id: makeId(),
    loanId,
    serialNo: item.serialNo,
    dueDate: item.dueDate,
    expectedAmount: item.expectedAmount,
  }));

  return {
    ...state,
    nextCustomerNo: customerNo + 1,
    customers: [...state.customers, newCustomer],
    loans: [...state.loans, newLoan],
    installments: [...state.installments, ...newInstallments],
    auditLogs: appendAudit(
      state,
      'CUSTOMER_CREATED',
      'CUSTOMER',
      customerId,
      `Created #${customerNoFormatted} ${cleanName} (${input.collectionType}, ₹${repaymentAmount})`
    ),
  };
}

/** Append-only payment record. Never overwrites existing payments. */
export function recordPayment(
  state: LedgerDatabaseState,
  input: {
    loanId: string;
    customerId: string;
    installmentId: string;
    installmentSerialNo: number;
    amount: number;
    paymentDate: string;
    remark: string;
    replacesPaymentId?: string;
  }
): LedgerDatabaseState {
  const amount = assertNonNegativeInt(input.amount, 'Received amount');
  const now = new Date().toISOString();
  const paymentId = makeId();

  const customer = state.customers.find((c) => c.id === input.customerId);
  const payment: Payment = {
    id: paymentId,
    loanId: input.loanId,
    customerId: input.customerId,
    installmentId: input.installmentId,
    installmentSerialNo: input.installmentSerialNo,
    amount,
    paymentDate: input.paymentDate || getTodayISO(),
    recordedAt: now,
    remark: input.remark.trim(),
    status: 'ACTIVE',
    replacesPaymentId: input.replacesPaymentId,
  };

  return {
    ...state,
    payments: [...state.payments, payment],
    auditLogs: appendAudit(
      state,
      'PAYMENT_CREATED',
      'PAYMENT',
      paymentId,
      `Recorded ₹${amount} for #${customer?.customerNoFormatted ?? ''} ${customer?.name ?? ''} (Entry #${input.installmentSerialNo})${input.replacesPaymentId ? ' [Replacement]' : ''}`,
      input.remark.trim() || undefined
    ),
  };
}

/** Voids a payment without deleting it (required reason + timestamp + audit entry). */
export function voidPayment(
  state: LedgerDatabaseState,
  paymentId: string,
  reason: string
): LedgerDatabaseState {
  const cleanReason = reason.trim();
  if (!cleanReason) {
    throw new Error('A reason is required to void a payment.');
  }
  const existing = state.payments.find((p) => p.id === paymentId);
  if (!existing) throw new Error('Payment not found.');
  if (existing.status === 'VOIDED') return state;

  const now = new Date().toISOString();
  const customer = state.customers.find((c) => c.id === existing.customerId);

  return {
    ...state,
    payments: state.payments.map((p) =>
      p.id === paymentId
        ? { ...p, status: 'VOIDED', voidReason: cleanReason, voidedAt: now }
        : p
    ),
    auditLogs: appendAudit(
      state,
      'PAYMENT_VOIDED',
      'PAYMENT',
      paymentId,
      `Voided ₹${existing.amount} for #${customer?.customerNoFormatted ?? ''} ${customer?.name ?? ''} (Entry #${existing.installmentSerialNo})`,
      cleanReason
    ),
  };
}

export function restoreVoidedPayment(
  state: LedgerDatabaseState,
  paymentId: string
): LedgerDatabaseState {
  const existing = state.payments.find((p) => p.id === paymentId);
  if (!existing || existing.status === 'ACTIVE') return state;

  const now = new Date().toISOString();
  const customer = state.customers.find((c) => c.id === existing.customerId);

  return {
    ...state,
    payments: state.payments.map((p) =>
      p.id === paymentId ? { ...p, status: 'ACTIVE', restoredAt: now } : p
    ),
    auditLogs: appendAudit(
      state,
      'PAYMENT_RESTORED',
      'PAYMENT',
      paymentId,
      `Restored voided payment ₹${existing.amount} for #${customer?.customerNoFormatted ?? ''} ${customer?.name ?? ''}`
    ),
  };
}

export function toggleCustomerInactive(
  state: LedgerDatabaseState,
  customerId: string
): LedgerDatabaseState {
  const target = state.customers.find((c) => c.id === customerId);
  if (!target) return state;
  const nextInactive = !target.isInactive;
  const now = new Date().toISOString();

  return {
    ...state,
    customers: state.customers.map((c) =>
      c.id === customerId ? { ...c, isInactive: nextInactive, updatedAt: now } : c
    ),
    auditLogs: appendAudit(
      state,
      'CUSTOMER_STATUS_CHANGED',
      'CUSTOMER',
      customerId,
      `Marked #${target.customerNoFormatted} ${target.name} as ${nextInactive ? 'INACTIVE' : 'ACTIVE'}`
    ),
  };
}

export function updateCustomerProfile(
  state: LedgerDatabaseState,
  customerId: string,
  updates: { name: string; mobile: string; place: string; notes: string }
): LedgerDatabaseState {
  const target = state.customers.find((c) => c.id === customerId);
  if (!target) return state;
  const now = new Date().toISOString();

  return {
    ...state,
    customers: state.customers.map((c) =>
      c.id === customerId
        ? {
            ...c,
            name: updates.name.trim() || c.name,
            mobile: updates.mobile.trim() || c.mobile,
            place: updates.place.trim(),
            notes: updates.notes.trim(),
            updatedAt: now,
          }
        : c
    ),
    auditLogs: appendAudit(
      state,
      'CUSTOMER_UPDATED',
      'CUSTOMER',
      customerId,
      `Updated profile for #${target.customerNoFormatted} ${updates.name.trim() || target.name}`
    ),
  };
}

export function addRouteArea(state: LedgerDatabaseState, name: string): LedgerDatabaseState {
  const clean = name.trim();
  if (!clean) throw new Error('Area / Route name is required.');
  const now = new Date().toISOString();
  const route: RouteArea = { id: makeId(), name: clean, createdAt: now, updatedAt: now };

  return {
    ...state,
    routes: [...state.routes, route],
    auditLogs: appendAudit(state, 'ROUTE_CREATED', 'ROUTE', route.id, `Added route "${clean}"`),
  };
}

export function updateRouteArea(
  state: LedgerDatabaseState,
  routeId: string,
  name: string
): LedgerDatabaseState {
  const clean = name.trim();
  if (!clean) throw new Error('Area / Route name is required.');
  const now = new Date().toISOString();

  return {
    ...state,
    routes: state.routes.map((r) => (r.id === routeId ? { ...r, name: clean, updatedAt: now } : r)),
    auditLogs: appendAudit(state, 'ROUTE_UPDATED', 'ROUTE', routeId, `Renamed route to "${clean}"`),
  };
}

export function deleteRouteArea(state: LedgerDatabaseState, routeId: string): LedgerDatabaseState {
  const target = state.routes.find((r) => r.id === routeId);
  if (!target) return state;

  return {
    ...state,
    routes: state.routes.filter((r) => r.id !== routeId),
    loans: state.loans.map((l) => (l.routeId === routeId ? { ...l, routeId: undefined } : l)),
    auditLogs: appendAudit(
      state,
      'ROUTE_DELETED',
      'ROUTE',
      routeId,
      `Deleted route "${target.name}"`
    ),
  };
}

export function deleteCustomerPermanent(
  state: LedgerDatabaseState,
  customerId: string
): LedgerDatabaseState {
  const target = state.customers.find((c) => c.id === customerId);
  if (!target) return state;

  const remainingLoans = state.loans.filter((l) => l.customerId !== customerId);
  const remainingLoanIds = new Set(remainingLoans.map((l) => l.id));

  return {
    ...state,
    customers: state.customers.filter((c) => c.id !== customerId),
    loans: remainingLoans,
    installments: state.installments.filter((i) => remainingLoanIds.has(i.loanId)),
    payments: state.payments.filter((p) => p.customerId !== customerId),
    auditLogs: appendAudit(
      state,
      'CUSTOMER_DELETED',
      'CUSTOMER',
      customerId,
      `Deleted #${target.customerNoFormatted} ${target.name} (Private PIN verified)`
    ),
  };
}

export function deleteAllDemoCustomers(state: LedgerDatabaseState): LedgerDatabaseState {
  const demoIds = new Set(state.customers.filter((c) => c.isDemo).map((c) => c.id));
  if (demoIds.size === 0) return state;

  const remainingCustomers = state.customers.filter((c) => !demoIds.has(c.id));
  const remainingLoans = state.loans.filter((l) => !demoIds.has(l.customerId));
  const remainingLoanIds = new Set(remainingLoans.map((l) => l.id));

  return {
    ...state,
    nextCustomerNo: remainingCustomers.length === 0 ? 1 : state.nextCustomerNo,
    customers: remainingCustomers,
    loans: remainingLoans,
    installments: state.installments.filter((i) => remainingLoanIds.has(i.loanId)),
    payments: state.payments.filter((p) => !demoIds.has(p.customerId)),
    auditLogs: appendAudit(
      state,
      'CUSTOMER_STATUS_CHANGED',
      'CUSTOMER',
      'demo-cleanup',
      `Removed ${demoIds.size} [Demo] sample accounts`
    ),
  };
}
