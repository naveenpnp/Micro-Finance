import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { DriveBackupVersion, LedgerDatabaseState } from '../types/ledger';
import {
  bytesToBase64,
  encryptBackupSnapshot,
  PBKDF2_BACKUP_ITERATIONS,
} from '../engine/cryptoBackup';

export const DRIVE_APPDATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
export const GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
export const MAX_DRIVE_BACKUP_VERSIONS = 10;

// Initialize Firebase app singleton
const firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);

// Strict in-memory token caches — NEVER stored in localStorage or sessionStorage
let cachedDriveAccessToken: string | null = null;
let cachedGmailAccessToken: string | null = null;
let isSigningIn = false;

export interface GoogleAccountProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
}

export function userToProfile(user: User): GoogleAccountProfile {
  return {
    uid: user.uid,
    email: user.email || '',
    displayName: user.displayName || user.email || 'Google Account',
    photoURL: user.photoURL || undefined,
  };
}

export function subscribeAuthState(
  onUserChange: (profile: GoogleAccountProfile | null, hasDriveToken: boolean) => void
): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (user) {
      onUserChange(userToProfile(user), Boolean(cachedDriveAccessToken));
    } else if (!isSigningIn) {
      cachedDriveAccessToken = null;
      cachedGmailAccessToken = null;
      onUserChange(null, false);
    }
  });
}

/**
 * Step 1: Sign in with Google for IDENTITY ONLY (no Drive scope requested yet).
 * Uses stable Google/Firebase UID as the per-user local database ID.
 */
export async function signInWithGoogleIdentity(): Promise<GoogleAccountProfile> {
  isSigningIn = true;
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const result = await signInWithPopup(auth, provider);
    return userToProfile(result.user);
  } finally {
    isSigningIn = false;
  }
}

/**
 * Step 2: Separately request ONLY `https://www.googleapis.com/auth/drive.appdata`
 * when the user explicitly turns on Google Drive backup or initiates Drive restore.
 */
export async function authorizeDriveAppDataScope(
  loginHintEmail?: string
): Promise<{ profile: GoogleAccountProfile; accessToken: string }> {
  isSigningIn = true;
  try {
    const provider = new GoogleAuthProvider();
    provider.addScope(DRIVE_APPDATA_SCOPE);
    if (loginHintEmail) {
      provider.setCustomParameters({ login_hint: loginHintEmail, prompt: 'consent' });
    } else {
      provider.setCustomParameters({ prompt: 'consent' });
    }
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google Drive permission was not granted.');
    }
    cachedDriveAccessToken = credential.accessToken;
    return {
      profile: userToProfile(result.user),
      accessToken: cachedDriveAccessToken,
    };
  } finally {
    isSigningIn = false;
  }
}

export function getCachedDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export function clearDriveAccessToken(): void {
  cachedDriveAccessToken = null;
}

/**
 * Separately requests ONLY `https://www.googleapis.com/auth/gmail.send`
 * when the user explicitly requests Gmail OTP login or verified PIN/Password reset.
 */
export async function authorizeGmailSendScope(
  loginHintEmail?: string
): Promise<{ profile: GoogleAccountProfile; accessToken: string }> {
  isSigningIn = true;
  try {
    const provider = new GoogleAuthProvider();
    provider.addScope(GMAIL_SEND_SCOPE);
    if (loginHintEmail) {
      provider.setCustomParameters({ login_hint: loginHintEmail, prompt: 'select_account' });
    } else {
      provider.setCustomParameters({ prompt: 'select_account' });
    }
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Gmail verification permission was not granted.');
    }
    cachedGmailAccessToken = credential.accessToken;
    return {
      profile: userToProfile(result.user),
      accessToken: cachedGmailAccessToken,
    };
  } finally {
    isSigningIn = false;
  }
}

export function getCachedGmailAccessToken(): string | null {
  return cachedGmailAccessToken;
}

export function clearGmailAccessToken(): void {
  cachedGmailAccessToken = null;
}

export async function signOutGoogleAccount(): Promise<void> {
  cachedDriveAccessToken = null;
  cachedGmailAccessToken = null;
  await signOut(auth);
}

export class DrivePermissionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DrivePermissionError';
  }
}

export class GmailPermissionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GmailPermissionError';
  }
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function encodeBase64UrlUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/**
 * Sends a real 6-digit verification OTP email directly to the user's Gmail inbox
 * via the Gmail v1 REST API (`users/me/messages/send`).
 * Must only be invoked AFTER explicit user confirmation in the UI.
 */
export async function sendOtpEmailViaGmail(params: {
  token: string;
  toEmail: string;
  otpCode: string;
  purpose: 'LOGIN' | 'RESET_CREDENTIALS';
  accountHolderName?: string;
  businessName?: string;
}): Promise<{ messageId: string }> {
  const toEmail = sanitizeHeaderValue(params.toEmail);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
    throw new Error('A valid Gmail address is required to send the OTP.');
  }

  const businessLabel = sanitizeHeaderValue(params.businessName || 'Micro Finance');
  const holderName = sanitizeHeaderValue(params.accountHolderName || 'Account Holder');
  const isReset = params.purpose === 'RESET_CREDENTIALS';

  const subject = isReset
    ? `${businessLabel}: Verification Code to Reset PIN & Password`
    : `${businessLabel}: Your Login Verification OTP`;

  const actionDescription = isReset
    ? 'reset your Private 4-Digit PIN and Account Password'
    : 'sign in to your Micro Finance ledger';

  const plainBody = [
    `Hello ${holderName},`,
    '',
    `Use this 6-digit verification OTP to ${actionDescription}:`,
    '',
    `    ${params.otpCode}`,
    '',
    'This code expires in 5 minutes and can be tried up to 5 times.',
    'If you did not request this verification code, ignore this email and keep your PIN and password private.',
    '',
    `— ${businessLabel}`,
  ].join('\r\n');

  const rawMime = [
    `To: ${toEmail}`,
    `Subject: ${subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    plainBody,
  ].join('\r\n');

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      raw: encodeBase64UrlUtf8(rawMime),
    }),
  });

  if (res.status === 401 || res.status === 403) {
    cachedGmailAccessToken = null;
    throw new GmailPermissionError(
      'Gmail send permission expired or was not granted. Please sign in with Google again and allow sending verification emails.'
    );
  }
  if (!res.ok) {
    let detail = '';
    try {
      const errJson = (await res.json()) as { error?: { message?: string } };
      detail = errJson.error?.message ? `: ${errJson.error.message}` : '';
    } catch {
      // ignore parse failure
    }
    throw new Error(`Could not send Gmail OTP (${res.status})${detail}`);
  }

  const data = (await res.json()) as { id?: string };
  return { messageId: data.id || 'sent' };
}

export interface DriveApiTransport {
  listFiles: (token: string) => Promise<DriveBackupVersion[]>;
  uploadFile: (
    token: string,
    fileName: string,
    content: string,
    appProperties: Record<string, string>
  ) => Promise<DriveBackupVersion>;
  downloadFile: (token: string, fileId: string) => Promise<string>;
  deleteFile: (token: string, fileId: string) => Promise<void>;
}

/**
 * Real Google Drive v3 REST API transport targeting ONLY `spaces=appDataFolder`.
 */
export const realGoogleDriveTransport: DriveApiTransport = {
  async listFiles(token: string): Promise<DriveBackupVersion[]> {
    const url =
      'https://www.googleapis.com/drive/v3/files?' +
      new URLSearchParams({
        spaces: 'appDataFolder',
        fields: 'files(id,name,size,createdTime,appProperties)',
        orderBy: 'createdTime desc',
        pageSize: '50',
      }).toString();

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (res.status === 401 || res.status === 403) {
      cachedDriveAccessToken = null;
      throw new DrivePermissionError('Google Drive permission expired or was revoked.');
    }
    if (!res.ok) {
      throw new Error(`Google Drive list failed (${res.status}).`);
    }
    const json = (await res.json()) as {
      files?: Array<{
        id: string;
        name: string;
        size?: string;
        createdTime?: string;
        appProperties?: { sha256?: string };
      }>;
    };
    return (json.files || [])
      .filter((f) => f.name.endsWith('.enc'))
      .map((f) => ({
        id: f.id,
        name: f.name,
        size: Number(f.size || 0),
        createdTime: f.createdTime || new Date().toISOString(),
        sha256: f.appProperties?.sha256,
      }));
  },

  async uploadFile(
    token: string,
    fileName: string,
    content: string,
    appProperties: Record<string, string>
  ): Promise<DriveBackupVersion> {
    const metadata = {
      name: fileName,
      parents: ['appDataFolder'],
      mimeType: 'application/octet-stream',
      appProperties,
    };

    const boundary = `mf_boundary_${Date.now()}`;
    const body =
      `--${boundary}\r\n` +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      `${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\n` +
      'Content-Type: application/octet-stream\r\n\r\n' +
      `${content}\r\n` +
      `--${boundary}--`;

    const res = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,createdTime,appProperties',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body,
      }
    );

    if (res.status === 401 || res.status === 403) {
      cachedDriveAccessToken = null;
      throw new DrivePermissionError('Google Drive permission expired or was revoked.');
    }
    if (!res.ok) {
      throw new Error(`Google Drive upload failed (${res.status}).`);
    }

    const file = (await res.json()) as {
      id: string;
      name: string;
      size?: string;
      createdTime?: string;
      appProperties?: { sha256?: string };
    };

    return {
      id: file.id,
      name: file.name,
      size: Number(file.size || new TextEncoder().encode(content).byteLength),
      createdTime: file.createdTime || new Date().toISOString(),
      sha256: file.appProperties?.sha256,
    };
  },

  async downloadFile(token: string, fileId: string): Promise<string> {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    if (res.status === 401 || res.status === 403) {
      cachedDriveAccessToken = null;
      throw new DrivePermissionError('Google Drive permission expired or was revoked.');
    }
    if (!res.ok) {
      throw new Error(`Google Drive download failed (${res.status}).`);
    }
    return res.text();
  },

  async deleteFile(token: string, fileId: string): Promise<void> {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    if (res.status === 401 || res.status === 403) {
      cachedDriveAccessToken = null;
      throw new DrivePermissionError('Google Drive permission expired or was revoked.');
    }
    if (!res.ok && res.status !== 404) {
      throw new Error(`Google Drive delete failed (${res.status}).`);
    }
  },
};

/**
 * Full verified backup pipeline:
 * 1. Encrypts full snapshot with AES-256-GCM + PBKDF2-SHA256 (600,000 iterations) + AAD header
 * 2. Uploads as a NEW file `mf-<id>-<timestamp>.enc` to Drive `appDataFolder`
 * 3. Lists files and VERIFIES the newly uploaded file exists with exact byte size AND SHA-256 in appProperties
 * 4. ONLY AFTER verification succeeds, prunes older backup versions beyond the newest 10 (if allowPrune is true)
 * Never overwrites the only valid backup!
 */
export async function performVerifiedDriveBackup(params: {
  state: LedgerDatabaseState;
  passphraseOrKey: string | CryptoKey;
  saltB64: string;
  token: string;
  transport?: DriveApiTransport;
  iterations?: number;
  allowPrune?: boolean;
}): Promise<{
  uploaded: DriveBackupVersion;
  prunedCount: number;
  remainingVersions: DriveBackupVersion[];
}> {
  const {
    state,
    passphraseOrKey,
    saltB64,
    token,
    transport = realGoogleDriveTransport,
    iterations = PBKDF2_BACKUP_ITERATIONS,
    allowPrune = true,
  } = params;

  const { envelope, serialized } = await encryptBackupSnapshot(
    state,
    passphraseOrKey,
    saltB64,
    iterations
  );

  const expectedByteSize = new TextEncoder().encode(serialized).byteLength;
  const shortId = state.userId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 10) || 'user';
  const fileName = `mf-${shortId}-${Date.now()}.enc`;

  const uploaded = await transport.uploadFile(token, fileName, serialized, {
    sha256: envelope.sha256Hex,
    userId: state.userId,
    format: envelope.header.format,
  });

  // Verify the uploaded file exists in appDataFolder with exact byte size and SHA-256
  const listed = await transport.listFiles(token);
  const verified = listed.find(
    (f) =>
      f.id === uploaded.id &&
      f.size === expectedByteSize &&
      f.sha256 === envelope.sha256Hex
  );

  if (!verified) {
    throw new Error(
      'Backup verification failed: uploaded file size or SHA-256 checksum could not be confirmed in Google Drive.'
    );
  }

  let prunedCount = 0;
  let remaining = listed;
  if (allowPrune && listed.length > MAX_DRIVE_BACKUP_VERSIONS) {
    const sortedNewestFirst = [...listed].sort((a, b) =>
      b.createdTime.localeCompare(a.createdTime)
    );
    const toDelete = sortedNewestFirst.slice(MAX_DRIVE_BACKUP_VERSIONS);
    for (const oldFile of toDelete) {
      if (oldFile.id !== uploaded.id) {
        await transport.deleteFile(token, oldFile.id);
        prunedCount++;
      }
    }
    remaining = sortedNewestFirst.slice(0, MAX_DRIVE_BACKUP_VERSIONS);
  }

  return { uploaded: verified, prunedCount, remainingVersions: remaining };
}
