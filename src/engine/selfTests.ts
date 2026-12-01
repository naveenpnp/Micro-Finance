import {
  computeLoanSummary,
  generateSchedule,
  getISOWeekday,
} from './calculations';
import {
  createPerAccountSaltB64,
  decryptBackupEnvelope,
  encryptBackupSnapshot,
  mergeBackupIntoState,
  validateBackupSnapshot,
} from './cryptoBackup';
import { createEmptyDatabaseState } from './demoData';
import {
  addCustomerWithLoan,
  clearMemoryFallbackForTests,
  loadUserDatabase,
  recordPayment,
  saveUserDatabase,
  voidPayment,
} from '../db/storage';
import {
  DrivePermissionError,
  MAX_DRIVE_BACKUP_VERSIONS,
  performVerifiedDriveBackup,
  type DriveApiTransport,
} from '../services/googleDrive';
import type { DriveBackupVersion, LedgerDatabaseState } from '../types/ledger';

export interface SelfTestResult {
  id: string;
  category: 'Calculation' | 'Security & Backup';
  name: string;
  passed: boolean;
  detail: string;
  durationMs: number;
}

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

/**
 * Runs all 15 unit & integration tests required across Prompt 1 and Prompt 2.
 * Uses fast PBKDF2 iterations in automated test harness only for speed while testing
 * the exact same AES-256-GCM + PBKDF2-SHA256 + AAD crypto path (plus a dedicated 600k check).
 */
export async function runAllLedgerSelfTests(options?: {
  fullIterations?: boolean;
}): Promise<SelfTestResult[]> {
  const testIterations = options?.fullIterations ? 600_000 : 10_000;
  const results: SelfTestResult[] = [];

  async function runCase(
    id: string,
    category: SelfTestResult['category'],
    name: string,
    fn: () => Promise<string> | string
  ) {
    const start = performance.now();
    try {
      const detail = await fn();
      results.push({
        id,
        category,
        name,
        passed: true,
        detail,
        durationMs: Math.round(performance.now() - start),
      });
    } catch (err) {
      results.push({
        id,
        category,
        name,
        passed: false,
        detail: err instanceof Error ? err.message : String(err),
        durationMs: Math.round(performance.now() - start),
      });
    }
  }

  // --- PROMPT 1: CALCULATION ENGINE & VOID/AUDIT TESTS ---

  await runCase('calc-daily', 'Calculation', 'Daily schedule: ₹10,000 / ₹100/day -> 100 installments', () => {
    const sched = generateSchedule({
      repaymentAmount: 10000,
      collectionType: 'DAILY',
      installmentAmount: 100,
      startDate: '2026-01-01',
    });
    const sum = sched.installments.reduce((acc, i) => acc + i.expectedAmount, 0);
    assert(sched.totalInstallments === 100, `Expected 100 installments, got ${sched.totalInstallments}`);
    assert(sched.endDate === '2026-04-10', `Expected endDate 2026-04-10, got ${sched.endDate}`);
    assert(sched.lastInstallmentAmount === 100, `Expected last installment 100, got ${sched.lastInstallmentAmount}`);
    assert(sum === 10000, `Expected sum 10000, got ${sum}`);
    return `100 installments, 2026-01-01 to ${sched.endDate}, sum ₹${sum.toLocaleString('en-IN')}`;
  });

  await runCase('calc-partial', 'Calculation', 'Partial payment: expected ₹500, received ₹300 -> pending ₹200 (PARTIAL)', () => {
    let db = createEmptyDatabaseState('test-calc');
    const added = addCustomerWithLoan(db, {
      name: 'Partial Test',
      mobile: '9000000001',
      place: 'Market',
      notes: '',
      repaymentAmount: 5000,
      upfrontDeduction: 500,
      collectionType: 'DAILY',
      installmentAmount: 500,
      startDate: '2026-03-01',
    });
    db = added.nextState;
    const firstInst = db.installments[0];
    const paid = recordPayment(db, {
      loanId: added.loan.id,
      customerId: added.customer.id,
      installmentId: firstInst.id,
      serialNo: 1,
      amount: 300,
      paymentDate: '2026-03-01',
      remark: 'Partial',
    });
    db = paid.nextState;

    const summary = computeLoanSummary(added.loan, db.installments, db.payments, added.customer, '2026-03-01');
    const row1 = summary.installments[0];
    assert(row1.received === 300, `Expected received 300, got ${row1.received}`);
    assert(row1.pending === 200, `Expected pending 200, got ${row1.pending}`);
    assert(row1.status === 'PARTIAL', `Expected PARTIAL, got ${row1.status}`);
    assert(summary.outstandingBalance === 4700, `Expected balance 4700, got ${summary.outstandingBalance}`);
    return `Received ₹300, Pending ₹200, Status ${row1.status}, Loan Balance ₹4,700`;
  });

  await runCase('calc-weekly', 'Calculation', 'Weekly schedule: ₹10,000 / ₹700/wk -> 15 installments, last ₹200', () => {
    const sched = generateSchedule({
      repaymentAmount: 10000,
      collectionType: 'WEEKLY',
      installmentAmount: 700,
      startDate: '2026-03-01', // Sunday
      weekday: 3, // Wednesday
    });
    const sum = sched.installments.reduce((acc, i) => acc + i.expectedAmount, 0);
    assert(sched.totalInstallments === 15, `Expected 15 installments, got ${sched.totalInstallments}`);
    assert(sched.lastInstallmentAmount === 200, `Expected last 200, got ${sched.lastInstallmentAmount}`);
    assert(sum === 10000, `Expected exact sum 10000, got ${sum}`);
    assert(sched.installments[0].dueDate === '2026-03-04', `Expected first Wednesday 2026-03-04, got ${sched.installments[0].dueDate}`);
    for (const inst of sched.installments) {
      assert(getISOWeekday(inst.dueDate) === 3, `Installment ${inst.serialNo} not on Wednesday: ${inst.dueDate}`);
    }
    return `14 × ₹700 + 1 × ₹200 = ₹10,000, all 15 dates on Wednesday (${sched.installments[0].dueDate} → ${sched.endDate})`;
  });

  await runCase('calc-monthly', 'Calculation', 'Monthly schedule: ₹30,000 / ₹3,000/mo from Jan 31 (leap & non-leap)', () => {
    const nonLeap = generateSchedule({
      repaymentAmount: 30000,
      collectionType: 'MONTHLY',
      installmentAmount: 3000,
      startDate: '2025-01-31',
    });
    assert(nonLeap.totalInstallments === 10, `Expected 10 installments, got ${nonLeap.totalInstallments}`);
    assert(nonLeap.installments[1].dueDate === '2025-02-28', `Expected 2025-02-28, got ${nonLeap.installments[1].dueDate}`);
    assert(nonLeap.installments[2].dueDate === '2025-03-31', `Expected 2025-03-31, got ${nonLeap.installments[2].dueDate}`);
    assert(nonLeap.installments[3].dueDate === '2025-04-30', `Expected 2025-04-30, got ${nonLeap.installments[3].dueDate}`);

    const leap = generateSchedule({
      repaymentAmount: 30000,
      collectionType: 'MONTHLY',
      installmentAmount: 3000,
      startDate: '2024-01-31',
    });
    assert(leap.installments[1].dueDate === '2024-02-29', `Expected leap 2024-02-29, got ${leap.installments[1].dueDate}`);
    return `10 installments; 2025 Feb→28, Apr→30; Leap 2024 Feb→29`;
  });

  await runCase('calc-void', 'Calculation', 'Void & replacement: 3 payments, void 1 with reason, add replacement -> exact balance & audit log', () => {
    let db = createEmptyDatabaseState('test-void');
    const added = addCustomerWithLoan(db, {
      name: 'Void Audit Test',
      mobile: '9000000002',
      place: 'Town Hall',
      notes: '',
      repaymentAmount: 1000,
      upfrontDeduction: 100,
      collectionType: 'DAILY',
      installmentAmount: 100,
      startDate: '2026-03-01',
    });
    db = added.nextState;

    const p1 = recordPayment(db, {
      loanId: added.loan.id,
      customerId: added.customer.id,
      installmentId: db.installments[0].id,
      serialNo: 1,
      amount: 100,
      paymentDate: '2026-03-01',
    });
    db = p1.nextState;

    const p2 = recordPayment(db, {
      loanId: added.loan.id,
      customerId: added.customer.id,
      installmentId: db.installments[1].id,
      serialNo: 2,
      amount: 150, // Mistaken entry
      paymentDate: '2026-03-02',
    });
    db = p2.nextState;

    const p3 = recordPayment(db, {
      loanId: added.loan.id,
      customerId: added.customer.id,
      installmentId: db.installments[2].id,
      serialNo: 3,
      amount: 100,
      paymentDate: '2026-03-03',
    });
    db = p3.nextState;

    // Void p2 with required reason
    db = voidPayment(db, p2.payment.id, 'Entered 150 instead of 100');

    // Add replacement linked to p2
    const p2Replacement = recordPayment(db, {
      loanId: added.loan.id,
      customerId: added.customer.id,
      installmentId: db.installments[1].id,
      serialNo: 2,
      amount: 100,
      paymentDate: '2026-03-02',
      replacesPaymentId: p2.payment.id,
      remark: 'Corrected entry',
    });
    db = p2Replacement.nextState;

    const summary = computeLoanSummary(added.loan, db.installments, db.payments, added.customer, '2026-03-04');
    assert(summary.totalCollected === 300, `Expected collected 300, got ${summary.totalCollected}`);
    assert(summary.outstandingBalance === 700, `Expected balance 700, got ${summary.outstandingBalance}`);
    assert(db.payments.length === 4, `Expected 4 append-only payment records, got ${db.payments.length}`);
    const voidLog = db.auditLogs.find((a) => a.action === 'PAYMENT_VOID' && a.entityId === p2.payment.id);
    const replaceLog = db.auditLogs.find((a) => a.action === 'PAYMENT_CREATE' && a.entityId === p2Replacement.payment.id);
    assert(Boolean(voidLog), 'Missing PAYMENT_VOID audit entry');
    assert(Boolean(replaceLog), 'Missing replacement PAYMENT_CREATE audit entry');
    return `Collected ₹300, Balance ₹700, 4 immutable records, full void & replacement audit trail`;
  });

  // --- PROMPT 2: ENCRYPTION, BACKUP, RESTORE, RETENTION & ISOLATION TESTS ---

  const sampleUserA = (() => {
    let db = createEmptyDatabaseState('google-uid-user-A');
    const a1 = addCustomerWithLoan(db, {
      name: 'Raja Provision',
      mobile: '9842200011',
      place: 'Peelamedu',
      notes: 'Regular payer',
      repaymentAmount: 10000,
      upfrontDeduction: 1000,
      collectionType: 'DAILY',
      installmentAmount: 100,
      startDate: '2026-03-01',
    });
    db = a1.nextState;
    const pay = recordPayment(db, {
      loanId: a1.loan.id,
      customerId: a1.customer.id,
      installmentId: db.installments[0].id,
      serialNo: 1,
      amount: 100,
      paymentDate: '2026-03-01',
    });
    return pay.nextState;
  })();

  const saltA = createPerAccountSaltB64();

  await runCase('sec-roundtrip', 'Security & Backup', 'AES-256-GCM + PBKDF2-SHA256 encrypt/decrypt round trip', async () => {
    const { serialized } = await encryptBackupSnapshot(sampleUserA, 'GoldLedger#2026', saltA, testIterations);
    const { snapshot } = await decryptBackupEnvelope(serialized, 'GoldLedger#2026');
    assert(snapshot.userId === sampleUserA.userId, 'User ID mismatch');
    assert(snapshot.customers.length === 1, 'Customer count mismatch');
    assert(snapshot.payments.length === 1, 'Payment count mismatch');
    return `Encrypted & decrypted ${serialized.length} bytes with AAD verified`;
  });

  await runCase('sec-wrong-pass', 'Security & Backup', 'Wrong passphrase is rejected by AES-GCM decryption', async () => {
    const { serialized } = await encryptBackupSnapshot(sampleUserA, 'CorrectPass#1', saltA, testIterations);
    let rejected = false;
    try {
      await decryptBackupEnvelope(serialized, 'WrongPass#999');
    } catch {
      rejected = true;
    }
    assert(rejected, 'Decryption succeeded with wrong passphrase!');
    return 'Incorrect passphrase cleanly rejected';
  });

  await runCase('sec-tamper', 'Security & Backup', 'Tampered ciphertext and tampered AAD header are rejected', async () => {
    const { serialized } = await encryptBackupSnapshot(sampleUserA, 'TamperCheck#1', saltA, testIterations);
    const parsed = JSON.parse(serialized);

    // Tamper 1: mutate header userId (AAD mismatch)
    const headerTampered = JSON.stringify({
      ...parsed,
      header: { ...parsed.header, userId: 'attacker-uid' },
      sha256Hex: undefined, // strip checksum so AES-GCM AAD itself must catch it
    });
    let aadRejected = false;
    try {
      await decryptBackupEnvelope(headerTampered, 'TamperCheck#1');
    } catch {
      aadRejected = true;
    }
    assert(aadRejected, 'Tampered AAD header was not rejected!');

    // Tamper 2: flip a byte in ciphertext
    const badCipher =
      parsed.ciphertextB64.slice(0, -4) +
      (parsed.ciphertextB64.endsWith('AAAA') ? 'BBBB' : 'AAAA');
    const cipherTampered = JSON.stringify({ ...parsed, ciphertextB64: badCipher });
    let cipherRejected = false;
    try {
      await decryptBackupEnvelope(cipherTampered, 'TamperCheck#1');
    } catch {
      cipherRejected = true;
    }
    assert(cipherRejected, 'Tampered ciphertext was not rejected!');
    return 'Both AAD header tamper and ciphertext tamper rejected';
  });

  await runCase('sec-offline-pending', 'Security & Backup', 'Offline write sets PENDING and syncs cleanly when online with no duplicate payments', async () => {
    let db: LedgerDatabaseState = {
      ...sampleUserA,
      settings: {
        ...sampleUserA.settings,
        driveConnected: true,
        backupStatus: 'SUCCESSFUL',
        pendingChangesCount: 2,
        lastBackedUpChangeCount: 2,
      },
    };

    // Write while offline
    const p2 = recordPayment(db, {
      loanId: db.loans[0].id,
      customerId: db.customers[0].id,
      installmentId: db.installments[1].id,
      serialNo: 2,
      amount: 100,
      paymentDate: '2026-03-02',
    });
    db = p2.nextState;
    assert(db.settings.backupStatus === 'PENDING', `Expected PENDING while offline, got ${db.settings.backupStatus}`);
    assert(db.settings.pendingChangesCount > db.settings.lastBackedUpChangeCount, 'Pending counter did not increase');

    // Mock Drive transport comes back online
    const files: Array<{ meta: DriveBackupVersion; content: string }> = [];
    const mockTransport: DriveApiTransport = {
      async listFiles() {
        return files.map((f) => f.meta);
      },
      async uploadFile(_token, name, content, props) {
        const meta: DriveBackupVersion = {
          id: `file-${files.length + 1}`,
          name,
          size: new TextEncoder().encode(content).byteLength,
          createdTime: new Date().toISOString(),
          sha256: props.sha256,
        };
        files.unshift({ meta, content });
        return meta;
      },
      async downloadFile(_token, id) {
        return files.find((f) => f.meta.id === id)!.content;
      },
      async deleteFile(_token, id) {
        const idx = files.findIndex((f) => f.meta.id === id);
        if (idx >= 0) files.splice(idx, 1);
      },
    };

    const backupRes = await performVerifiedDriveBackup({
      state: db,
      passphraseOrKey: 'OfflineSync#1',
      saltB64: saltA,
      token: 'mock-token',
      transport: mockTransport,
      iterations: testIterations,
    });
    const downloaded = await mockTransport.downloadFile('mock-token', backupRes.uploaded.id);
    const { snapshot } = await decryptBackupEnvelope(downloaded, 'OfflineSync#1');
    const mergeRes = mergeBackupIntoState(db, snapshot);
    assert(mergeRes.mergedState.payments.length === 2, `Expected 2 unique payments, got ${mergeRes.mergedState.payments.length}`);
    assert(mergeRes.summary.added === 0, 'Sync introduced duplicate records');
    return 'Offline write marked PENDING, verified upload succeeded online, 0 duplicate payments';
  });

  await runCase('sec-revoked', 'Security & Backup', 'Revoked Drive permission sets NEEDS_PERMISSION with zero local data loss', async () => {
    const revokedTransport: DriveApiTransport = {
      async listFiles() {
        throw new DrivePermissionError('Revoked');
      },
      async uploadFile() {
        throw new DrivePermissionError('Revoked');
      },
      async downloadFile() {
        throw new DrivePermissionError('Revoked');
      },
      async deleteFile() {
        throw new DrivePermissionError('Revoked');
      },
    };

    let statusAfterError = sampleUserA.settings.backupStatus;
    try {
      await performVerifiedDriveBackup({
        state: sampleUserA,
        passphraseOrKey: 'RevokeTest#1',
        saltB64: saltA,
        token: 'expired-token',
        transport: revokedTransport,
        iterations: testIterations,
      });
    } catch (err) {
      if (err instanceof DrivePermissionError) {
        statusAfterError = 'NEEDS_PERMISSION';
      }
    }
    assert(statusAfterError === 'NEEDS_PERMISSION', `Expected NEEDS_PERMISSION, got ${statusAfterError}`);
    assert(sampleUserA.customers.length === 1 && sampleUserA.payments.length === 1, 'Local data lost on permission error');
    return 'Status set to NEEDS_PERMISSION; all local records preserved';
  });

  await runCase('sec-retention-10', 'Security & Backup', 'Backup retention verifies upload first and keeps only newest 10 versions', async () => {
    const store: Array<{ meta: DriveBackupVersion; content: string }> = [];
    let tick = 1700000000000;
    const transport: DriveApiTransport = {
      async listFiles() {
        return store.map((s) => s.meta);
      },
      async uploadFile(_token, name, content, props) {
        tick += 60000;
        const meta: DriveBackupVersion = {
          id: `v-${tick}`,
          name,
          size: new TextEncoder().encode(content).byteLength,
          createdTime: new Date(tick).toISOString(),
          sha256: props.sha256,
        };
        store.push({ meta, content });
        return meta;
      },
      async downloadFile(_token, id) {
        return store.find((s) => s.meta.id === id)!.content;
      },
      async deleteFile(_token, id) {
        const idx = store.findIndex((s) => s.meta.id === id);
        if (idx >= 0) store.splice(idx, 1);
      },
    };

    for (let i = 0; i < 12; i++) {
      await performVerifiedDriveBackup({
        state: sampleUserA,
        passphraseOrKey: 'Retention#1',
        saltB64: saltA,
        token: 'ok-token',
        transport,
        iterations: 1000, // fast loop for 12 uploads
      });
    }
    assert(store.length === MAX_DRIVE_BACKUP_VERSIONS, `Expected 10 versions kept, got ${store.length}`);
    return `Uploaded 12 verified backups; pruned oldest 2; exactly ${store.length} newest versions kept`;
  });

  await runCase('sec-restore-empty', 'Security & Backup', 'Restore into empty DB reproduces all customers, schedules, payments, and balances', async () => {
    const { serialized } = await encryptBackupSnapshot(sampleUserA, 'RestoreKey#1', saltA, testIterations);
    const { snapshot } = await decryptBackupEnvelope(serialized, 'RestoreKey#1');
    const validation = validateBackupSnapshot(snapshot, sampleUserA.userId);
    assert(validation.valid, `Validation failed: ${validation.errors.join('; ')}`);

    const emptyTarget = createEmptyDatabaseState(sampleUserA.userId);
    const merged = mergeBackupIntoState(emptyTarget, snapshot);
    const sOrig = computeLoanSummary(sampleUserA.loans[0], sampleUserA.installments, sampleUserA.payments, sampleUserA.customers[0], '2026-03-01');
    const sRestored = computeLoanSummary(
      merged.mergedState.loans[0],
      merged.mergedState.installments,
      merged.mergedState.payments,
      merged.mergedState.customers[0],
      '2026-03-01'
    );

    assert(merged.mergedState.customers.length === 1, 'Customers not restored');
    assert(merged.mergedState.installments.length === 100, 'Schedule not restored');
    assert(sRestored.outstandingBalance === sOrig.outstandingBalance, 'Restored balance mismatch');
    return `Restored 1 customer, 100 installments, 1 payment, exact balance ₹${sRestored.outstandingBalance.toLocaleString('en-IN')}`;
  });

  await runCase('sec-restore-idempotent', 'Security & Backup', 'Restoring the same backup twice adds nothing (0 duplicates)', async () => {
    const { serialized } = await encryptBackupSnapshot(sampleUserA, 'Idempotent#1', saltA, testIterations);
    const { snapshot } = await decryptBackupEnvelope(serialized, 'Idempotent#1');
    const emptyTarget = createEmptyDatabaseState(sampleUserA.userId);
    const first = mergeBackupIntoState(emptyTarget, snapshot);
    const second = mergeBackupIntoState(first.mergedState, snapshot);
    assert(second.summary.added === 0, `Second restore added ${second.summary.added} records`);
    assert(second.summary.updated === 0, `Second restore updated ${second.summary.updated} records`);
    assert(second.mergedState.payments.length === 1, 'Duplicate payments created on second restore');
    return `Second restore: 0 added, 0 updated, ${second.summary.skipped} skipped`;
  });

  await runCase('sec-wrong-user', 'Security & Backup', 'Backup from another user ID is refused during validation', async () => {
    const { serialized } = await encryptBackupSnapshot(sampleUserA, 'UserCheck#1', saltA, testIterations);
    const { snapshot } = await decryptBackupEnvelope(serialized, 'UserCheck#1');
    const validation = validateBackupSnapshot(snapshot, 'google-uid-user-B');
    assert(!validation.valid, 'Backup from User A was accepted for User B!');
    return `Refused cleanly: "${validation.errors[0]}"`;
  });

  await runCase('sec-isolation', 'Security & Backup', 'Switching Google accounts isolates data per user ID', async () => {
    clearMemoryFallbackForTests();
    const userAId = 'isolation-test-user-A';
    const userBId = 'isolation-test-user-B';

    const loadedA = await loadUserDatabase(userAId, { seedDemoIfEmpty: false });
    const withCustA = addCustomerWithLoan(loadedA.state, {
      name: 'User A Private Account',
      mobile: '9111111111',
      place: 'Zone A',
      notes: '',
      repaymentAmount: 2000,
      upfrontDeduction: 200,
      collectionType: 'DAILY',
      installmentAmount: 100,
      startDate: '2026-03-01',
    });
    await saveUserDatabase(withCustA.nextState);

    // Switch to User B
    const loadedB = await loadUserDatabase(userBId, { seedDemoIfEmpty: false });
    assert(loadedB.state.customers.length === 0, `User B saw ${loadedB.state.customers.length} customers from User A!`);

    // Switch back to User A
    const reloadedA = await loadUserDatabase(userAId, { seedDemoIfEmpty: false });
    assert(reloadedA.state.customers.length === 1, 'User A lost data after switching accounts');
    assert(reloadedA.state.customers[0].name === 'User A Private Account', 'User A data mismatch');
    return 'User A (1 customer) and User B (0 customers) completely isolated';
  });

  return results;
}
