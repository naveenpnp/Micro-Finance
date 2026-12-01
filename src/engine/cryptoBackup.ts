import type {
  BackupEnvelope,
  BackupHeader,
  BackupMergeResult,
  BackupValidationResult,
  LedgerDatabaseState,
  MergeConflict,
} from '../types/ledger';

export const PBKDF2_BACKUP_ITERATIONS = 600_000;
export const PBKDF2_PIN_ITERATIONS = 100_000;

function getSubtle(): SubtleCrypto {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    return globalThis.crypto.subtle;
  }
  throw new Error('Web Crypto API is unavailable in this environment.');
}

function getRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

export function generateUUID(): string {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  const bytes = getRandomBytes(16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytesToHex(bytes);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0) throw new Error('Invalid hex string');
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await getSubtle().digest('SHA-256', copy);
  return bytesToHex(new Uint8Array(digest));
}

/**
 * Generates a salted PBKDF2-SHA256 hash for the user's PIN.
 * Plaintext PIN is NEVER stored.
 */
export async function hashPin(
  pin: string,
  existingSaltHex?: string
): Promise<{ hashHex: string; saltHex: string }> {
  const saltBytes = existingSaltHex ? hexToBytes(existingSaltHex) : getRandomBytes(16);
  const saltCopy = new Uint8Array(saltBytes.byteLength);
  saltCopy.set(saltBytes);

  const keyMaterial = await getSubtle().importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const derivedBits = await getSubtle().deriveBits(
    {
      name: 'PBKDF2',
      salt: saltCopy,
      iterations: PBKDF2_PIN_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  return {
    hashHex: bytesToHex(new Uint8Array(derivedBits)),
    saltHex: bytesToHex(saltCopy),
  };
}

export async function verifyPin(
  pin: string,
  storedHashHex: string,
  storedSaltHex: string
): Promise<boolean> {
  const { hashHex } = await hashPin(pin, storedSaltHex);
  return constantTimeEqual(hashHex, storedHashHex);
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Generates a salted PBKDF2-SHA256 hash for the user's account password.
 * Plaintext password is NEVER stored.
 */
export async function hashPassword(
  password: string,
  existingSaltHex?: string
): Promise<{ hashHex: string; saltHex: string }> {
  return hashPin(password, existingSaltHex);
}

export async function verifyPassword(
  password: string,
  storedHashHex: string,
  storedSaltHex: string
): Promise<boolean> {
  const { hashHex } = await hashPassword(password, storedSaltHex);
  return constantTimeEqual(hashHex, storedHashHex);
}

/**
 * Generates an unbiased, cryptographically secure 6-digit numeric OTP using Web Crypto CSPRNG.
 */
export function generateSecureSixDigitOtp(): string {
  const range = 1_000_000;
  const maxUnbiased = Math.floor(0x1_0000_0000 / range) * range;
  const buf = new Uint32Array(1);
  let value = 0;
  do {
    globalThis.crypto.getRandomValues(buf);
    value = buf[0];
  } while (value >= maxUnbiased);
  return String(value % range).padStart(6, '0');
}

/**
 * Computes a salted SHA-256 hash of a 6-digit OTP so plaintext OTP is never stored in memory.
 */
export async function hashOtpCode(
  otp: string,
  existingSaltHex?: string
): Promise<{ hashHex: string; saltHex: string }> {
  const saltHex = existingSaltHex || bytesToHex(getRandomBytes(16));
  const hashHex = await sha256Hex(`${saltHex}:${otp.trim()}`);
  return { hashHex, saltHex };
}

export async function verifyOtpCode(
  otp: string,
  storedHashHex: string,
  storedSaltHex: string
): Promise<boolean> {
  const { hashHex } = await hashOtpCode(otp, storedSaltHex);
  return constantTimeEqual(hashHex, storedHashHex);
}

/**
 * Derives a non-extractable AES-256-GCM CryptoKey from passphrase + per-account random salt
 * using PBKDF2-SHA256 with 600,000 iterations.
 */
export async function deriveBackupKey(
  passphrase: string,
  saltBytes: Uint8Array,
  iterations: number = PBKDF2_BACKUP_ITERATIONS
): Promise<CryptoKey> {
  if (!passphrase || passphrase.length < 6) {
    throw new Error('Backup passphrase must be at least 6 characters.');
  }
  const saltCopy = new Uint8Array(saltBytes.byteLength);
  saltCopy.set(saltBytes);

  const keyMaterial = await getSubtle().importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return getSubtle().deriveKey(
    {
      name: 'PBKDF2',
      salt: saltCopy,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export function createPerAccountSaltB64(): string {
  return bytesToBase64(getRandomBytes(16));
}

function encodeAAD(header: BackupHeader): Uint8Array {
  // Deterministic canonical JSON for AAD authentication (userId + timestamp + format)
  const canonical = JSON.stringify({
    format: header.format,
    version: header.version,
    userId: header.userId,
    createdAt: header.createdAt,
  });
  return new TextEncoder().encode(canonical);
}

/**
 * Encrypts a full user snapshot JSON using AES-256-GCM with PBKDF2-SHA256 (600,000 iterations),
 * authenticating header (userId + timestamp) as AAD.
 */
export async function encryptBackupSnapshot(
  state: LedgerDatabaseState,
  passphraseOrKey: string | CryptoKey,
  saltB64: string,
  iterations: number = PBKDF2_BACKUP_ITERATIONS
): Promise<{ envelope: BackupEnvelope; serialized: string }> {
  const saltBytes = base64ToBytes(saltB64);
  const key =
    typeof passphraseOrKey === 'string'
      ? await deriveBackupKey(passphraseOrKey, saltBytes, iterations)
      : passphraseOrKey;

  const header: BackupHeader = {
    format: 'micro-finance-ledger-v1',
    version: 1,
    userId: state.userId,
    createdAt: new Date().toISOString(),
  };

  const iv = getRandomBytes(12);
  const ivCopy = new Uint8Array(iv.byteLength);
  ivCopy.set(iv);

  const aad = encodeAAD(header);
  const aadCopy = new Uint8Array(aad.byteLength);
  aadCopy.set(aad);

  // Strip local-only PIN/password hashes from cloud payload while keeping user ledger state clean.
  const sanitizedState: LedgerDatabaseState = {
    ...state,
    settings: {
      ...state.settings,
      pinHash: undefined,
      pinSalt: undefined,
      passwordHash: undefined,
      passwordSalt: undefined,
    },
  };

  const plaintext = new TextEncoder().encode(JSON.stringify(sanitizedState));
  const encryptedBuf = await getSubtle().encrypt(
    {
      name: 'AES-GCM',
      iv: ivCopy,
      additionalData: aadCopy,
    },
    key,
    plaintext
  );

  const ciphertextBytes = new Uint8Array(encryptedBuf);
  const ciphertextB64 = bytesToBase64(ciphertextBytes);

  const corePayload = JSON.stringify({
    header,
    saltB64,
    ivB64: bytesToBase64(ivCopy),
    iterations,
    ciphertextB64,
  });
  const digest = await sha256Hex(corePayload);

  const envelope: BackupEnvelope = {
    header,
    saltB64,
    ivB64: bytesToBase64(ivCopy),
    iterations,
    ciphertextB64,
    sha256Hex: digest,
  };

  return { envelope, serialized: JSON.stringify(envelope) };
}

/**
 * Decrypts and verifies an encrypted backup envelope.
 * Rejects wrong passphrase, tampered ciphertext, tampered AAD header, or corrupted digest.
 */
export async function decryptBackupEnvelope(
  serialized: string,
  passphrase: string
): Promise<{ header: BackupHeader; snapshot: LedgerDatabaseState }> {
  let envelope: BackupEnvelope;
  try {
    envelope = JSON.parse(serialized) as BackupEnvelope;
  } catch {
    throw new Error('Backup file is not valid JSON.');
  }

  if (
    !envelope?.header ||
    envelope.header.format !== 'micro-finance-ledger-v1' ||
    envelope.header.version !== 1 ||
    !envelope.saltB64 ||
    !envelope.ivB64 ||
    !envelope.ciphertextB64
  ) {
    throw new Error('Unsupported or corrupted backup file format.');
  }

  // Verify SHA-256 envelope checksum first
  const expectedCore = JSON.stringify({
    header: envelope.header,
    saltB64: envelope.saltB64,
    ivB64: envelope.ivB64,
    iterations: envelope.iterations,
    ciphertextB64: envelope.ciphertextB64,
  });
  const actualDigest = await sha256Hex(expectedCore);
  if (envelope.sha256Hex && actualDigest !== envelope.sha256Hex) {
    throw new Error('Backup file integrity check failed (file was tampered with).');
  }

  const saltBytes = base64ToBytes(envelope.saltB64);
  const ivBytes = base64ToBytes(envelope.ivB64);
  const ivCopy = new Uint8Array(ivBytes.byteLength);
  ivCopy.set(ivBytes);

  const cipherBytes = base64ToBytes(envelope.ciphertextB64);
  const cipherCopy = new Uint8Array(cipherBytes.byteLength);
  cipherCopy.set(cipherBytes);

  const aad = encodeAAD(envelope.header);
  const aadCopy = new Uint8Array(aad.byteLength);
  aadCopy.set(aad);

  const key = await deriveBackupKey(
    passphrase,
    saltBytes,
    envelope.iterations || PBKDF2_BACKUP_ITERATIONS
  );

  let plaintextBuf: ArrayBuffer;
  try {
    plaintextBuf = await getSubtle().decrypt(
      {
        name: 'AES-GCM',
        iv: ivCopy,
        additionalData: aadCopy,
      },
      key,
      cipherCopy
    );
  } catch {
    throw new Error('Incorrect passphrase or tampered backup file.');
  }

  const decoded = new TextDecoder().decode(plaintextBuf);
  const snapshot = JSON.parse(decoded) as LedgerDatabaseState;
  return { header: envelope.header, snapshot };
}

/**
 * Validates a decrypted backup snapshot BEFORE merging into the local database:
 * - Format & schema version
 * - Matching userId (never allow restoring another user's backup)
 * - No duplicate IDs in any collection
 * - Referential integrity (every loan -> real customer; every installment -> real loan/customer; every payment -> real loan/customer)
 * - Schedule totals equal each loan's repaymentAmount
 */
export function validateBackupSnapshot(
  snapshot: LedgerDatabaseState,
  expectedUserId: string
): BackupValidationResult {
  const errors: string[] = [];

  if (!snapshot || typeof snapshot !== 'object') {
    return { valid: false, errors: ['Snapshot payload is empty or invalid.'] };
  }
  if (snapshot.schemaVersion !== 1) {
    errors.push(`Unsupported schema version: ${String(snapshot.schemaVersion)}`);
  }
  if (snapshot.userId !== expectedUserId) {
    errors.push(
      `Backup belongs to a different account (${snapshot.userId}) and cannot be restored into (${expectedUserId}).`
    );
  }

  if (
    !Array.isArray(snapshot.customers) ||
    !Array.isArray(snapshot.loans) ||
    !Array.isArray(snapshot.installments) ||
    !Array.isArray(snapshot.payments) ||
    !Array.isArray(snapshot.routes) ||
    !Array.isArray(snapshot.auditLogs)
  ) {
    errors.push('Snapshot is missing required tables.');
    return { valid: false, errors };
  }

  const checkUnique = (label: string, items: Array<{ id: string }>) => {
    const seen = new Set<string>();
    for (const item of items) {
      if (!item.id) {
        errors.push(`${label} contains an entry with missing ID.`);
      } else if (seen.has(item.id)) {
        errors.push(`Duplicate ${label} ID detected: ${item.id}`);
      } else {
        seen.add(item.id);
      }
    }
    return seen;
  };

  const customerIds = checkUnique('customer', snapshot.customers);
  const loanIds = checkUnique('loan', snapshot.loans);
  checkUnique('installment', snapshot.installments);
  checkUnique('payment', snapshot.payments);
  checkUnique('route', snapshot.routes);
  checkUnique('auditLog', snapshot.auditLogs);

  const loanMap = new Map(snapshot.loans.map((l) => [l.id, l]));

  for (const loan of snapshot.loans) {
    if (!customerIds.has(loan.customerId)) {
      errors.push(`Loan ${loan.id} references missing customer ${loan.customerId}.`);
    }
    if (!Number.isInteger(loan.repaymentAmount) || loan.repaymentAmount <= 0) {
      errors.push(`Loan ${loan.id} has invalid repaymentAmount.`);
    }
  }

  const sumByLoan = new Map<string, number>();
  for (const inst of snapshot.installments) {
    if (!loanIds.has(inst.loanId)) {
      errors.push(`Installment ${inst.id} references missing loan ${inst.loanId}.`);
    }
    if (!customerIds.has(inst.customerId)) {
      errors.push(`Installment ${inst.id} references missing customer ${inst.customerId}.`);
    }
    sumByLoan.set(inst.loanId, (sumByLoan.get(inst.loanId) ?? 0) + inst.expectedAmount);
  }

  for (const [loanId, loan] of loanMap.entries()) {
    const schedSum = sumByLoan.get(loanId) ?? 0;
    if (schedSum !== loan.repaymentAmount) {
      errors.push(
        `Loan ${loanId} schedule sum (${schedSum}) does not match repaymentAmount (${loan.repaymentAmount}).`
      );
    }
  }

  for (const payment of snapshot.payments) {
    if (!loanIds.has(payment.loanId)) {
      errors.push(`Payment ${payment.id} references missing loan ${payment.loanId}.`);
    }
    if (!customerIds.has(payment.customerId)) {
      errors.push(`Payment ${payment.id} references missing customer ${payment.customerId}.`);
    }
    if (!Number.isInteger(payment.amount) || payment.amount < 0) {
      errors.push(`Payment ${payment.id} has invalid amount.`);
    }
  }

  return { valid: errors.length === 0, errors };
}

function stableEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Deterministic, atomic, non-destructive merge of validated backup into local database state.
 * Merge rules:
 * - Add records whose ID is unknown
 * - Skip identical records (restoring twice adds nothing)
 * - Apply a VOID from backup to a payment that is still ACTIVE locally
 * - Update an editable record (Customer, Loan, Route) only if its revision is higher
 * - For anything else keep the local record and list it as a conflict
 * - NEVER delete local data
 */
export function mergeBackupIntoState(
  local: LedgerDatabaseState,
  backup: LedgerDatabaseState
): BackupMergeResult {
  let added = 0;
  let updated = 0;
  let skipped = 0;
  let voidsApplied = 0;
  const conflicts: MergeConflict[] = [];

  function mergeEditable<T extends { id: string; revision: number }>(
    entityType: 'CUSTOMER' | 'LOAN' | 'ROUTE',
    localList: T[],
    backupList: T[]
  ): T[] {
    const map = new Map<string, T>(localList.map((item) => [item.id, item]));
    for (const incoming of backupList) {
      const existing = map.get(incoming.id);
      if (!existing) {
        map.set(incoming.id, incoming);
        added++;
      } else if (stableEqual(existing, incoming)) {
        skipped++;
      } else if (incoming.revision > existing.revision) {
        map.set(incoming.id, incoming);
        updated++;
      } else if (incoming.revision < existing.revision) {
        skipped++;
      } else {
        // Same revision but different content -> keep local and flag conflict
        conflicts.push({
          entityType,
          id: incoming.id,
          reason: `Same revision (${existing.revision}) with different data; kept local copy.`,
        });
      }
    }
    return Array.from(map.values());
  }

  const routes = mergeEditable('ROUTE', local.routes, backup.routes);
  const customers = mergeEditable('CUSTOMER', local.customers, backup.customers);
  const loans = mergeEditable('LOAN', local.loans, backup.loans);

  // Installments (immutable schedule items)
  const instMap = new Map(local.installments.map((i) => [i.id, i]));
  for (const incoming of backup.installments) {
    const existing = instMap.get(incoming.id);
    if (!existing) {
      instMap.set(incoming.id, incoming);
      added++;
    } else {
      skipped++;
    }
  }

  // Payments (append-only + void propagation)
  const paymentMap = new Map(local.payments.map((p) => [p.id, p]));
  for (const incoming of backup.payments) {
    const existing = paymentMap.get(incoming.id);
    if (!existing) {
      paymentMap.set(incoming.id, incoming);
      added++;
    } else if (stableEqual(existing, incoming)) {
      skipped++;
    } else if (existing.status === 'ACTIVE' && incoming.status === 'VOIDED') {
      paymentMap.set(incoming.id, {
        ...existing,
        status: 'VOIDED',
        voidReason: incoming.voidReason,
        voidedAt: incoming.voidedAt,
      });
      voidsApplied++;
      updated++;
    } else if (existing.status === 'VOIDED' && incoming.status === 'ACTIVE') {
      // Never un-void a locally voided payment
      skipped++;
    } else {
      conflicts.push({
        entityType: 'PAYMENT',
        id: incoming.id,
        reason: 'Payment record differs from local copy; kept local record.',
      });
    }
  }

  // Audit logs (append-only union)
  const auditMap = new Map(local.auditLogs.map((a) => [a.id, a]));
  for (const incoming of backup.auditLogs) {
    if (!auditMap.has(incoming.id)) {
      auditMap.set(incoming.id, incoming);
      added++;
    } else {
      skipped++;
    }
  }

  const auditLogs = Array.from(auditMap.values()).sort((a, b) =>
    b.timestamp.localeCompare(a.timestamp)
  );

  const mergedState: LedgerDatabaseState = {
    ...local,
    nextCustomerSeq: Math.max(local.nextCustomerSeq, backup.nextCustomerSeq),
    routes,
    customers: customers.sort((a, b) => a.customerNo.localeCompare(b.customerNo)),
    loans,
    installments: Array.from(instMap.values()),
    payments: Array.from(paymentMap.values()),
    auditLogs,
    settings: {
      ...local.settings,
      mobileNumber: local.settings.mobileNumber || backup.settings?.mobileNumber || '',
    },
  };

  return {
    mergedState,
    summary: { added, updated, skipped, voidsApplied, conflicts },
  };
}
