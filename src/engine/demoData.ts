import type {
  AuditLogEntry,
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
  formatCustomerNo,
  generateSchedule,
  getISOWeekday,
  getTodayISO,
} from './calculations';
import { createPerAccountSaltB64, generateUUID } from './cryptoBackup';

export function createEmptyDatabaseState(userId: string): LedgerDatabaseState {
  return {
    schemaVersion: 1,
    userId,
    nextCustomerSeq: 1,
    routes: [],
    customers: [],
    loans: [],
    installments: [],
    payments: [],
    auditLogs: [],
    settings: {
      appLockEnabled: false,
      biometricEnabled: false,
      mobileNumber: '',
      autoBackupEnabled: false,
      driveConnected: false,
      backupPassphraseSalt: createPerAccountSaltB64(),
      backupStatus: 'IDLE',
      pendingChangesCount: 0,
      lastBackedUpChangeCount: 0,
    },
  };
}

/**
 * Seeds a fresh database with 4 clearly marked [Demo] customers covering
 * Daily, Weekly (weekday + route), and Monthly schedules with realistic
 * Paid, Partial, Pending, Missed, and Voided payment examples.
 * All demo records carry `isDemo: true` so they can be deleted cleanly in Settings.
 */
export function createSeededDemoDatabaseState(
  userId: string,
  todayStr: string = getTodayISO()
): LedgerDatabaseState {
  const base = createEmptyDatabaseState(userId);
  const nowIso = new Date().toISOString();

  const route1: RouteArea = {
    id: generateUUID(),
    name: 'Gandhipuram Market',
    area: 'Central Zone',
    revision: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  const route2: RouteArea = {
    id: generateUUID(),
    name: 'Town Hall Main',
    area: 'Old Market',
    revision: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  const route3: RouteArea = {
    id: generateUUID(),
    name: 'RS Puram West',
    area: 'Commercial Street',
    revision: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const routes = [route1, route2, route3];
  const customers: Customer[] = [];
  const loans: Loan[] = [];
  const installments: Installment[] = [];
  const payments: Payment[] = [];
  const auditLogs: AuditLogEntry[] = [];

  const todayWeekday: Weekday = getISOWeekday(todayStr);
  const tomorrowWeekday: Weekday = ((todayWeekday % 7) + 1) as Weekday;

  // 1. Daily customer: ₹10,000 repayment, ₹1,000 upfront deduction, ₹100/day -> 100 installments
  const c1Id = generateUUID();
  const l1Id = generateUUID();
  const c1Start = addDaysISO(todayStr, -12);
  const c1Sched = generateSchedule({
    repaymentAmount: 10000,
    collectionType: 'DAILY',
    installmentAmount: 100,
    startDate: c1Start,
  });

  customers.push({
    id: c1Id,
    customerNo: formatCustomerNo(1),
    name: '[Demo] Murugan Stores',
    mobile: '9842211001',
    place: 'Gandhipuram Bus Stand',
    notes: 'Demo daily collection account — can be removed in Settings',
    isInactive: false,
    isDemo: true,
    revision: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  loans.push({
    id: l1Id,
    customerId: c1Id,
    repaymentAmount: 10000,
    upfrontDeduction: 1000,
    collectionType: 'DAILY',
    installmentAmount: 100,
    startDate: c1Start,
    endDate: c1Sched.endDate,
    totalInstallments: c1Sched.totalInstallments,
    lastInstallmentAmount: c1Sched.lastInstallmentAmount,
    revision: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  const c1Insts: Installment[] = c1Sched.installments.map((s) => ({
    id: generateUUID(),
    loanId: l1Id,
    customerId: c1Id,
    serialNo: s.serialNo,
    dueDate: s.dueDate,
    expectedAmount: s.expectedAmount,
  }));
  installments.push(...c1Insts);

  // Mark days 1-9 paid, day 10 partial (₹60), day 11 missed, day 12 paid, day 13 (today) pending
  for (let i = 0; i < 12; i++) {
    const inst = c1Insts[i];
    if (i === 9) {
      // Partial payment
      payments.push({
        id: generateUUID(),
        loanId: l1Id,
        customerId: c1Id,
        installmentId: inst.id,
        serialNo: inst.serialNo,
        amount: 60,
        paymentDate: inst.dueDate,
        remark: 'Partial paid, balance ₹40 tomorrow',
        status: 'ACTIVE',
        createdAt: nowIso,
      });
    } else if (i === 10) {
      // Missed day
      continue;
    } else {
      payments.push({
        id: generateUUID(),
        loanId: l1Id,
        customerId: c1Id,
        installmentId: inst.id,
        serialNo: inst.serialNo,
        amount: 100,
        paymentDate: inst.dueDate,
        remark: '',
        status: 'ACTIVE',
        createdAt: nowIso,
      });
    }
  }

  // 2. Weekly customer (today's weekday + route1): ₹10,000, ₹700/week -> 15 installments (last ₹200)
  const c2Id = generateUUID();
  const l2Id = generateUUID();
  const c2Start = addDaysISO(todayStr, -21);
  const c2Sched = generateSchedule({
    repaymentAmount: 10000,
    collectionType: 'WEEKLY',
    installmentAmount: 700,
    startDate: c2Start,
    weekday: todayWeekday,
  });

  customers.push({
    id: c2Id,
    customerNo: formatCustomerNo(2),
    name: '[Demo] Lakshmi Textiles',
    mobile: '9842211002',
    place: 'Gandhipuram 2nd St',
    notes: 'Demo weekly account on Gandhipuram Market route',
    routeId: route1.id,
    weekday: todayWeekday,
    isInactive: false,
    isDemo: true,
    revision: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  loans.push({
    id: l2Id,
    customerId: c2Id,
    repaymentAmount: 10000,
    upfrontDeduction: 1000,
    collectionType: 'WEEKLY',
    installmentAmount: 700,
    startDate: c2Start,
    endDate: c2Sched.endDate,
    totalInstallments: c2Sched.totalInstallments,
    lastInstallmentAmount: c2Sched.lastInstallmentAmount,
    weekday: todayWeekday,
    routeId: route1.id,
    revision: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  const c2Insts: Installment[] = c2Sched.installments.map((s) => ({
    id: generateUUID(),
    loanId: l2Id,
    customerId: c2Id,
    serialNo: s.serialNo,
    dueDate: s.dueDate,
    expectedAmount: s.expectedAmount,
  }));
  installments.push(...c2Insts);

  // Pay first 3 weekly installments
  for (let i = 0; i < 3; i++) {
    const inst = c2Insts[i];
    payments.push({
      id: generateUUID(),
      loanId: l2Id,
      customerId: c2Id,
      installmentId: inst.id,
      serialNo: inst.serialNo,
      amount: 700,
      paymentDate: inst.dueDate,
      remark: 'Weekly collection',
      status: 'ACTIVE',
      createdAt: nowIso,
    });
  }

  // 3. Weekly customer on tomorrow's weekday + route2
  const c3Id = generateUUID();
  const l3Id = generateUUID();
  const c3Start = addDaysISO(todayStr, -13);
  const c3Sched = generateSchedule({
    repaymentAmount: 15000,
    collectionType: 'WEEKLY',
    installmentAmount: 1000,
    startDate: c3Start,
    weekday: tomorrowWeekday,
  });

  customers.push({
    id: c3Id,
    customerNo: formatCustomerNo(3),
    name: '[Demo] Selvi Flower Mart',
    mobile: '9842211003',
    place: 'Town Hall Flower Market',
    notes: 'Demo weekly customer — Town Hall route',
    routeId: route2.id,
    weekday: tomorrowWeekday,
    isInactive: false,
    isDemo: true,
    revision: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  loans.push({
    id: l3Id,
    customerId: c3Id,
    repaymentAmount: 15000,
    upfrontDeduction: 1500,
    collectionType: 'WEEKLY',
    installmentAmount: 1000,
    startDate: c3Start,
    endDate: c3Sched.endDate,
    totalInstallments: c3Sched.totalInstallments,
    lastInstallmentAmount: c3Sched.lastInstallmentAmount,
    weekday: tomorrowWeekday,
    routeId: route2.id,
    revision: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  const c3Insts: Installment[] = c3Sched.installments.map((s) => ({
    id: generateUUID(),
    loanId: l3Id,
    customerId: c3Id,
    serialNo: s.serialNo,
    dueDate: s.dueDate,
    expectedAmount: s.expectedAmount,
  }));
  installments.push(...c3Insts);

  // Pay first week partially
  if (c3Insts[0]) {
    payments.push({
      id: generateUUID(),
      loanId: l3Id,
      customerId: c3Id,
      installmentId: c3Insts[0].id,
      serialNo: 1,
      amount: 600,
      paymentDate: c3Insts[0].dueDate,
      remark: 'Partial paid at market',
      status: 'ACTIVE',
      createdAt: nowIso,
    });
  }

  // 4. Monthly customer: ₹30,000 repayment, ₹3,000/month -> 10 installments
  const c4Id = generateUUID();
  const l4Id = generateUUID();
  const c4Start = addDaysISO(todayStr, -60);
  const c4Sched = generateSchedule({
    repaymentAmount: 30000,
    collectionType: 'MONTHLY',
    installmentAmount: 3000,
    startDate: c4Start,
  });

  customers.push({
    id: c4Id,
    customerNo: formatCustomerNo(4),
    name: '[Demo] Karthik Auto Works',
    mobile: '9842211004',
    place: 'RS Puram DB Road',
    notes: 'Demo monthly installment account',
    isInactive: false,
    isDemo: true,
    revision: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  loans.push({
    id: l4Id,
    customerId: c4Id,
    repaymentAmount: 30000,
    upfrontDeduction: 3000,
    collectionType: 'MONTHLY',
    installmentAmount: 3000,
    startDate: c4Start,
    endDate: c4Sched.endDate,
    totalInstallments: c4Sched.totalInstallments,
    lastInstallmentAmount: c4Sched.lastInstallmentAmount,
    revision: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  const c4Insts: Installment[] = c4Sched.installments.map((s) => ({
    id: generateUUID(),
    loanId: l4Id,
    customerId: c4Id,
    serialNo: s.serialNo,
    dueDate: s.dueDate,
    expectedAmount: s.expectedAmount,
  }));
  installments.push(...c4Insts);

  // Pay first 2 monthly installments
  for (let i = 0; i < 2; i++) {
    const inst = c4Insts[i];
    payments.push({
      id: generateUUID(),
      loanId: l4Id,
      customerId: c4Id,
      installmentId: inst.id,
      serialNo: inst.serialNo,
      amount: 3000,
      paymentDate: inst.dueDate,
      remark: 'Monthly EMI paid',
      status: 'ACTIVE',
      createdAt: nowIso,
    });
  }

  // 5. Daily customer paid today so Today's Collection shows a real number immediately
  const c5Id = generateUUID();
  const l5Id = generateUUID();
  const c5Start = addDaysISO(todayStr, -5);
  const c5Sched = generateSchedule({
    repaymentAmount: 5000,
    collectionType: 'DAILY',
    installmentAmount: 250,
    startDate: c5Start,
  });

  customers.push({
    id: c5Id,
    customerNo: formatCustomerNo(5),
    name: '[Demo] Anbu Tea Stall',
    mobile: '9842211005',
    place: 'Cross Cut Road',
    notes: 'Demo daily customer — paid today',
    isInactive: false,
    isDemo: true,
    revision: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  loans.push({
    id: l5Id,
    customerId: c5Id,
    repaymentAmount: 5000,
    upfrontDeduction: 500,
    collectionType: 'DAILY',
    installmentAmount: 250,
    startDate: c5Start,
    endDate: c5Sched.endDate,
    totalInstallments: c5Sched.totalInstallments,
    lastInstallmentAmount: c5Sched.lastInstallmentAmount,
    revision: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  const c5Insts: Installment[] = c5Sched.installments.map((s) => ({
    id: generateUUID(),
    loanId: l5Id,
    customerId: c5Id,
    serialNo: s.serialNo,
    dueDate: s.dueDate,
    expectedAmount: s.expectedAmount,
  }));
  installments.push(...c5Insts);

  for (let i = 0; i <= 5; i++) {
    const inst = c5Insts[i];
    payments.push({
      id: generateUUID(),
      loanId: l5Id,
      customerId: c5Id,
      installmentId: inst.id,
      serialNo: inst.serialNo,
      amount: 250,
      paymentDate: inst.dueDate,
      remark: i === 5 ? 'Morning collection' : '',
      status: 'ACTIVE',
      createdAt: nowIso,
    });
  }

  auditLogs.push({
    id: generateUUID(),
    timestamp: nowIso,
    action: 'CUSTOMER_CREATE',
    entityType: 'CUSTOMER',
    entityId: 'demo-seed',
    summary: 'Loaded 5 clearly marked [Demo] accounts (can be removed anytime in Settings)',
  });

  return {
    ...base,
    nextCustomerSeq: 6,
    routes,
    customers,
    loans,
    installments,
    payments,
    auditLogs,
  };
}
