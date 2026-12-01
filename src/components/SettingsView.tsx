import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudOff,
  Download,
  FlaskConical,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Upload,
  X,
  AlertTriangle,
} from 'lucide-react';
import type {
  BackupMergeResult,
  DriveBackupVersion,
  LedgerDatabaseState,
} from '../types/ledger';
import type { GoogleAccountProfile } from '../services/googleDrive';
import { runAllLedgerSelfTests, type SelfTestResult } from '../engine/selfTests';
import { exportLocalJsonBackup } from '../services/exporter';
import { ConfirmDialog } from './ConfirmDialog';

interface SettingsViewProps {
  state: LedgerDatabaseState;
  googleProfile: GoogleAccountProfile | null;
  hasDriveToken: boolean;
  hasSessionBackupKey: boolean;
  driveVersions: DriveBackupVersion[];
  isBackingUp: boolean;
  isRestoring: boolean;
  onSignInGoogle: () => Promise<void>;
  onSignOutGoogle: () => Promise<void>;
  onSaveAccountProfile: (profile: {
    accountHolderName: string;
    businessName: string;
    mobileNumber: string;
    email: string;
  }) => void;
  onConnectDrive: () => Promise<void>;
  onDisconnectDrive: () => void;
  onToggleAutoBackup: (enabled: boolean) => void;
  onUnlockOrSetPassphrase: (passphrase: string, isNew: boolean) => Promise<void>;
  onBackupNow: () => Promise<void>;
  onRefreshDriveVersions: () => Promise<void>;
  onRestoreDriveVersion: (version: DriveBackupVersion, passphrase: string) => Promise<BackupMergeResult>;
  onRestoreLocalFile: (fileContent: string, passphrase?: string) => Promise<BackupMergeResult>;
  onSetupPinClick: () => void;
  onToggleAppLock: (enabled: boolean) => void;
  onToggleBiometric: (enabled: boolean) => void;
  onLockNow: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  state,
  googleProfile,
  hasDriveToken,
  hasSessionBackupKey,
  driveVersions,
  isBackingUp,
  isRestoring,
  onSignInGoogle,
  onSignOutGoogle,
  onSaveAccountProfile,
  onConnectDrive,
  onDisconnectDrive,
  onToggleAutoBackup,
  onUnlockOrSetPassphrase,
  onBackupNow,
  onRefreshDriveVersions,
  onRestoreDriveVersion,
  onRestoreLocalFile,
  onSetupPinClick,
  onToggleAppLock,
  onToggleBiometric,
  onLockNow,
}) => {
  const [holderNameDraft, setHolderNameDraft] = useState(state.settings.accountHolderName || '');
  const [businessNameDraft, setBusinessNameDraft] = useState(
    state.settings.businessName || 'Micro Finance'
  );
  const [mobileDraft, setMobileDraft] = useState(state.settings.mobileNumber || '');
  const [emailDraft, setEmailDraft] = useState(state.settings.email || googleProfile?.email || '');
  const [statusMsg, setStatusMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Passphrase setup / unlock modal
  const [passModalOpen, setPassModalOpen] = useState(false);
  const [pass1, setPass1] = useState('');
  const [pass2, setPass2] = useState('');
  const [passError, setPassError] = useState('');
  const [passBusy, setPassBusy] = useState(false);

  // Drive Restore Screen modal
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [selectedVersion, setSelectedVersion] = useState<DriveBackupVersion | null>(null);
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [restoreError, setRestoreError] = useState('');
  const [restoreSummary, setRestoreSummary] = useState<BackupMergeResult['summary'] | null>(null);

  // Local file input
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Confirmation dialogs
  const [confirmDisconnectDrive, setConfirmDisconnectDrive] = useState(false);
  const [confirmBackupUpload, setConfirmBackupUpload] = useState(false);

  // Built-in self-tests
  const [runningTests, setRunningTests] = useState(false);
  const [testResults, setTestResults] = useState<SelfTestResult[] | null>(null);

  const unsyncedCount = Math.max(
    0,
    (state.settings.pendingChangesCount || 0) - (state.settings.lastBackedUpChangeCount || 0)
  );

  const handlePassphraseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassError('');
    if (pass1.length < 6) {
      setPassError('Passphrase must be at least 6 characters.');
      return;
    }
    if (pass1 !== pass2) {
      setPassError('Passphrases do not match. Please enter the same passphrase twice.');
      return;
    }
    setPassBusy(true);
    try {
      await onUnlockOrSetPassphrase(pass1, !state.settings.lastBackupAt);
      setPassModalOpen(false);
      setPass1('');
      setPass2('');
      setStatusMsg({
        tone: 'ok',
        text: 'Backup encryption key derived (PBKDF2-SHA256, 600,000 iterations) and loaded in memory.',
      });
    } catch (err) {
      setPassError(err instanceof Error ? err.message : 'Failed to derive encryption key.');
    } finally {
      setPassBusy(false);
    }
  };

  const handleOpenRestoreScreen = async () => {
    setRestoreOpen(true);
    setRestoreError('');
    setRestoreSummary(null);
    setSelectedVersion(null);
    setRestorePassphrase('');
    try {
      await onRefreshDriveVersions();
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Unable to load backup versions.');
    }
  };

  const handleExecuteDriveRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVersion) {
      setRestoreError('Select a backup version first.');
      return;
    }
    if (!restorePassphrase) {
      setRestoreError('Enter your backup passphrase to decrypt.');
      return;
    }
    setRestoreError('');
    try {
      const res = await onRestoreDriveVersion(selectedVersion, restorePassphrase);
      setRestoreSummary(res.summary);
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Restore failed.');
    }
  };

  const handleLocalFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = await onRestoreLocalFile(text);
      setStatusMsg({
        tone: 'ok',
        text: `Local restore complete: ${res.summary.added} added, ${res.summary.updated} updated, ${res.summary.skipped} skipped, ${res.summary.conflicts.length} conflicts.`,
      });
    } catch (err) {
      setStatusMsg({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to import backup file.',
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRunTests = async () => {
    setRunningTests(true);
    try {
      const res = await runAllLedgerSelfTests({ fullIterations: false });
      setTestResults(res);
    } finally {
      setRunningTests(false);
    }
  };

  return (
    <div className="space-y-6 pb-10">
      <div>
        <h2 className="text-2xl font-bold text-[#F0CB6B]">Settings, Security &amp; Backup</h2>
        <p className="text-xs text-[#8E8778]">
          அமைப்புகள் · Private PIN security, offline backups, and AES-256-GCM Google Drive backup
        </p>
      </div>

      {statusMsg && (
        <div
          className={`rounded-2xl px-4 py-3.5 text-sm flex items-center justify-between gap-3 border ${
            statusMsg.tone === 'ok'
              ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300'
              : 'bg-red-500/12 border-red-500/30 text-red-300'
          }`}
        >
          <span>{statusMsg.text}</span>
          <button type="button" onClick={() => setStatusMsg(null)} className="p-1">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 1. Google Account & Per-User Database Isolation */}
      <section className="rounded-2xl bg-[#141418] border border-white/8 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#F3E8D0]">Account &amp; Data Isolation</h3>
            <p className="text-xs text-[#8E8778]">
              Each Google account uses its own isolated local IndexedDB database. One user never sees another user&apos;s data.
            </p>
          </div>
          {googleProfile && (
            <button
              type="button"
              onClick={onSignOutGoogle}
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-[#1C1C22] border border-white/10 px-4 text-xs font-semibold text-[#C8BFA8] hover:text-red-400 whitespace-nowrap"
            >
              <LogOut className="h-4 w-4" />
              Switch / Sign Out
            </button>
          )}
        </div>

        {/* Account Holder Profile Form */}
        <div className="rounded-xl bg-[#0C0C0E] border border-[#D4A83A]/20 p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#8E8778] mb-1">
                Account Holder Name
              </label>
              <input
                type="text"
                value={holderNameDraft}
                onChange={(e) => setHolderNameDraft(e.target.value)}
                placeholder="Account holder name"
                className="w-full min-h-[42px] rounded-xl bg-[#1C1C22] border border-white/10 px-3 text-sm text-[#F3E8D0]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#8E8778] mb-1">
                Business / Finance Name
              </label>
              <input
                type="text"
                value={businessNameDraft}
                onChange={(e) => setBusinessNameDraft(e.target.value)}
                placeholder="Micro Finance"
                className="w-full min-h-[42px] rounded-xl bg-[#1C1C22] border border-white/10 px-3 text-sm text-[#F3E8D0]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#8E8778] mb-1">
                Connected Mobile Number
              </label>
              <input
                type="tel"
                value={mobileDraft}
                onChange={(e) => setMobileDraft(e.target.value)}
                placeholder="10-digit mobile"
                className="w-full min-h-[42px] rounded-xl bg-[#1C1C22] border border-white/10 px-3 text-sm font-mono-num text-[#F3E8D0]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#8E8778] mb-1">
                Confirmed Email Address
              </label>
              <input
                type="email"
                value={emailDraft}
                onChange={(e) => setEmailDraft(e.target.value)}
                placeholder="name@gmail.com"
                className="w-full min-h-[42px] rounded-xl bg-[#1C1C22] border border-white/10 px-3 text-sm text-[#F3E8D0]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            {googleProfile ? (
              <p className="text-xs text-emerald-400">
                Google Linked: <span className="font-semibold">{googleProfile.email}</span>
              </p>
            ) : (
              <p className="text-xs text-[#8E8778]">
                Offline local account · Link Google below for Drive backups
              </p>
            )}
            <button
              type="button"
              onClick={() => {
                onSaveAccountProfile({
                  accountHolderName: holderNameDraft.trim(),
                  businessName: businessNameDraft.trim() || 'Micro Finance',
                  mobileNumber: mobileDraft.trim(),
                  email: emailDraft.trim(),
                });
                setStatusMsg({ tone: 'ok', text: 'Account profile saved.' });
              }}
              className="min-h-[40px] rounded-xl bg-[#D4A83A] px-4 text-xs font-bold text-[#0C0C0E]"
            >
              Save Profile
            </button>
          </div>
        </div>

        {!googleProfile && (
          <div className="max-w-sm">
            <button
              type="button"
              onClick={async () => {
                try {
                  await onSignInGoogle();
                  setStatusMsg({ tone: 'ok', text: 'Google account linked.' });
                } catch (err) {
                  setStatusMsg({
                    tone: 'err',
                    text: err instanceof Error ? err.message : 'Google Sign-In cancelled.',
                  });
                }
              }}
              className="gsi-material-button"
            >
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon">
                  <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                  </svg>
                </div>
                <span>Link Google Account</span>
              </div>
            </button>
          </div>
        )}
      </section>

      {/* 2. Encrypted Google Drive Backup & Sync (drive.appdata) */}
      <section className="rounded-2xl bg-[#141418] border border-[#D4A83A]/25 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            {state.settings.driveConnected ? (
              <Cloud className="h-5 w-5 text-[#D4A83A] mt-0.5 shrink-0" />
            ) : (
              <CloudOff className="h-5 w-5 text-[#8E8778] mt-0.5 shrink-0" />
            )}
            <div>
              <h3 className="text-base font-bold text-[#F3E8D0]">
                Encrypted Google Drive Backup (Private App Folder)
              </h3>
              <p className="text-xs text-[#8E8778]">
                AES-256-GCM · PBKDF2-SHA256 (600,000 iterations) · Authenticated AAD header · Keeps newest 10 verified versions
              </p>
            </div>
          </div>

          {state.settings.driveConnected && (
            <button
              type="button"
              onClick={() => setConfirmDisconnectDrive(true)}
              className="min-h-[40px] rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 text-xs font-semibold text-red-400 hover:bg-red-500/20 whitespace-nowrap"
            >
              Disconnect Drive
            </button>
          )}
        </div>

        {/* Status Warning if Needs Permission */}
        {state.settings.backupStatus === 'NEEDS_PERMISSION' && (
          <div className="rounded-xl bg-red-500/12 border border-red-500/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-sm text-red-200">
              <AlertTriangle className="h-5 w-5 text-red-400 shrink-0 mt-0.5" />
              <span>
                Google Drive permission expired or was revoked. Your collections continue saving locally safely. Re-authorize Drive access to resume cloud backup.
              </span>
            </div>
            <button
              type="button"
              onClick={async () => {
                try {
                  await onConnectDrive();
                  setStatusMsg({ tone: 'ok', text: 'Google Drive AppData permission granted.' });
                } catch (err) {
                  setStatusMsg({
                    tone: 'err',
                    text: err instanceof Error ? err.message : 'Drive permission denied.',
                  });
                }
              }}
              className="min-h-[42px] rounded-xl bg-[#D4A83A] px-4 text-xs font-bold text-[#0C0C0E] whitespace-nowrap"
            >
              Grant Permission
            </button>
          </div>
        )}

        {/* Metrics Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-[#0C0C0E] border border-white/8 p-4 text-sm">
          <div>
            <p className="text-xs text-[#8E8778]">Backup Status</p>
            <p className="mt-1 font-semibold text-[#F3E8D0]">{state.settings.backupStatus}</p>
          </div>
          <div>
            <p className="text-xs text-[#8E8778]">Last Successful</p>
            <p className="mt-1 font-mono-num text-xs text-[#C8BFA8]">
              {state.settings.lastBackupAt
                ? new Date(state.settings.lastBackupAt).toLocaleString('en-IN')
                : 'Never'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#8E8778]">Pending Writes</p>
            <p className="mt-1 font-mono-num font-bold text-[#D4A83A]">{unsyncedCount}</p>
          </div>
          <div>
            <p className="text-xs text-[#8E8778]">Encryption Key</p>
            <p className="mt-1 text-xs font-semibold text-[#C8BFA8]">
              {hasSessionBackupKey ? 'Active in memory' : 'Passphrase needed'}
            </p>
          </div>
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-3">
          {!state.settings.driveConnected || !hasDriveToken ? (
            <button
              type="button"
              onClick={async () => {
                try {
                  await onConnectDrive();
                  setStatusMsg({
                    tone: 'ok',
                    text: 'Google Drive private app folder connected. Set your encryption passphrase to start backing up.',
                  });
                } catch (err) {
                  setStatusMsg({
                    tone: 'err',
                    text: err instanceof Error ? err.message : 'Failed to connect Google Drive.',
                  });
                }
              }}
              className="min-h-[46px] inline-flex items-center gap-2 rounded-xl bg-[#D4A83A] px-5 text-sm font-bold text-[#0C0C0E] hover:bg-[#E7BE58]"
            >
              <Cloud className="h-4 w-4" />
              {state.settings.driveConnected ? 'Re-authorize Google Drive' : 'Connect Google Drive Backup'}
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => setPassModalOpen(true)}
            className="min-h-[46px] inline-flex items-center gap-2 rounded-xl bg-[#1C1C22] border border-[#D4A83A]/35 px-4 text-sm font-semibold text-[#D4A83A] hover:bg-[#D4A83A]/10"
          >
            <KeyRound className="h-4 w-4" />
            {hasSessionBackupKey ? 'Change Passphrase' : 'Set / Unlock Passphrase'}
          </button>

          {state.settings.driveConnected && hasDriveToken && (
            <>
              <button
                type="button"
                disabled={isBackingUp}
                onClick={() => {
                  if (!hasSessionBackupKey) {
                    setPassModalOpen(true);
                    return;
                  }
                  setConfirmBackupUpload(true);
                }}
                className="min-h-[46px] inline-flex items-center gap-2 rounded-xl bg-[#D4A83A] px-5 text-sm font-bold text-[#0C0C0E] hover:bg-[#E7BE58] disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${isBackingUp ? 'animate-spin' : ''}`} />
                {isBackingUp ? 'Encrypting & Uploading...' : 'Backup Now'}
              </button>

              <button
                type="button"
                onClick={handleOpenRestoreScreen}
                className="min-h-[46px] inline-flex items-center gap-2 rounded-xl bg-[#1C1C22] border border-white/10 px-4 text-sm font-semibold text-[#F3E8D0] hover:border-[#D4A83A]/40"
              >
                <CloudDownload className="h-4 w-4 text-[#D4A83A]" />
                Restore from Drive ({driveVersions.length})
              </button>
            </>
          )}
        </div>

        {/* Auto-backup Toggle */}
        <label className="flex items-center justify-between gap-4 pt-3 border-t border-white/8 cursor-pointer">
          <div>
            <p className="text-sm font-semibold text-[#F3E8D0]">Automatic Encrypted Backup</p>
            <p className="text-xs text-[#8E8778]">
              Backs up automatically after local changes, on app resume, and when internet reconnects.
            </p>
          </div>
          <input
            type="checkbox"
            checked={state.settings.autoBackupEnabled}
            onChange={(e) => onToggleAutoBackup(e.target.checked)}
            className="h-5 w-5 accent-[#D4A83A]"
          />
        </label>
      </section>

      {/* 3. Local File Backup & Restore (Offline JSON) */}
      <section className="rounded-2xl bg-[#141418] border border-white/8 p-5 sm:p-6 space-y-4">
        <div>
          <h3 className="text-base font-bold text-[#F3E8D0]">Local-Only File Backup (JSON)</h3>
          <p className="text-xs text-[#8E8778]">
            Works 100% offline. Export a JSON backup file to your device or merge from a saved backup without deleting local data.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => {
              exportLocalJsonBackup(state);
              setStatusMsg({ tone: 'ok', text: 'Local JSON backup file downloaded.' });
            }}
            className="min-h-[46px] inline-flex items-center gap-2 rounded-xl bg-[#1C1C22] border border-[#D4A83A]/35 px-4 text-sm font-semibold text-[#D4A83A] hover:bg-[#D4A83A]/10"
          >
            <Download className="h-4 w-4" />
            Download Local Backup (JSON)
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[46px] inline-flex items-center gap-2 rounded-xl bg-[#1C1C22] border border-white/10 px-4 text-sm font-semibold text-[#F3E8D0] hover:border-[#D4A83A]/40"
          >
            <Upload className="h-4 w-4 text-[#D4A83A]" />
            Restore / Merge Local JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleLocalFileChange}
            className="hidden"
          />
        </div>
      </section>

      {/* 4. PIN Security & App Lock */}
      <section className="rounded-2xl bg-[#141418] border border-white/8 p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Lock className="h-5 w-5 text-[#D4A83A]" />
          <h3 className="text-base font-bold text-[#F3E8D0]">PIN Lock &amp; App Security</h3>
        </div>

        <div className="space-y-3">
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-sm font-semibold text-[#F3E8D0]">Require 4-Digit PIN on Open</p>
              <p className="text-xs text-[#8E8778]">
                Stored as a salted PBKDF2-SHA256 hash — plaintext PIN is never saved.
              </p>
            </div>
            <input
              type="checkbox"
              checked={state.settings.appLockEnabled}
              onChange={(e) => {
                if (e.target.checked && !state.settings.pinHash) {
                  onSetupPinClick();
                } else {
                  onToggleAppLock(e.target.checked);
                }
              }}
              className="h-5 w-5 accent-[#D4A83A]"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-sm font-semibold text-[#F3E8D0]">Allow Biometric Quick Unlock</p>
              <p className="text-xs text-[#8E8778]">Optional quick unlock alongside your 4-digit PIN.</p>
            </div>
            <input
              type="checkbox"
              checked={state.settings.biometricEnabled}
              onChange={(e) => onToggleBiometric(e.target.checked)}
              className="h-5 w-5 accent-[#D4A83A]"
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          <button
            type="button"
            onClick={onSetupPinClick}
            className="min-h-[44px] rounded-xl bg-[#1C1C22] border border-white/10 px-4 text-sm font-semibold text-[#F3E8D0] hover:border-[#D4A83A]/40"
          >
            {state.settings.pinHash ? 'Change 4-Digit PIN' : 'Set 4-Digit PIN'}
          </button>
          {state.settings.pinHash && (
            <button
              type="button"
              onClick={onLockNow}
              className="min-h-[44px] rounded-xl bg-[#D4A83A]/15 border border-[#D4A83A]/35 px-4 text-sm font-semibold text-[#D4A83A]"
            >
              Lock App Now
            </button>
          )}
        </div>
      </section>

      {/* 5. Built-in Calculation & Backup Security Verification Suite */}
      <section className="rounded-2xl bg-[#141418] border border-white/8 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <FlaskConical className="h-5 w-5 text-[#D4A83A]" />
            <div>
              <h3 className="text-base font-bold text-[#F3E8D0]">
                Calculation &amp; Backup Security Tests (15 Cases)
              </h3>
              <p className="text-xs text-[#8E8778]">
                Verify daily/weekly/monthly schedules, void audit trail, AES-256-GCM encryption, tamper rejection, retention, and isolation.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={runningTests}
            onClick={handleRunTests}
            className="min-h-[44px] rounded-xl bg-[#D4A83A] px-5 text-sm font-bold text-[#0C0C0E] hover:bg-[#E7BE58] disabled:opacity-50 whitespace-nowrap"
          >
            {runningTests ? 'Running 15 Tests...' : 'Run All 15 Tests'}
          </button>
        </div>

        {testResults && (
          <div className="divide-y divide-white/8 rounded-xl bg-[#0C0C0E] border border-white/8 overflow-hidden">
            {testResults.map((t) => (
              <div key={t.id} className="px-4 py-3 flex items-start justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-[#F3E8D0] flex items-center gap-2">
                    <CheckCircle2
                      className={`h-4 w-4 shrink-0 ${t.passed ? 'text-emerald-400' : 'text-red-400'}`}
                    />
                    <span>{t.name}</span>
                  </p>
                  <p className="mt-0.5 text-[#8E8778] pl-6">{t.detail}</p>
                </div>
                <span
                  className={`font-mono-num font-bold shrink-0 ${
                    t.passed ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {t.passed ? 'PASS' : 'FAIL'} · {t.durationMs}ms
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Passphrase Modal */}
      {passModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#141418] border border-[#D4A83A]/30 p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-[#D4A83A]" />
                <h3 className="text-lg font-bold text-[#F3E8D0]">Backup Encryption Passphrase</h3>
              </div>
              <button
                type="button"
                onClick={() => setPassModalOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#8E8778] hover:bg-white/5"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 rounded-xl bg-amber-500/12 border border-amber-500/30 p-3.5 text-xs leading-relaxed text-amber-200">
              <strong>Important warning:</strong> Your backups are encrypted with AES-256-GCM using a key derived from this passphrase (PBKDF2-SHA256, 600,000 iterations). We never store your passphrase. <strong>A forgotten passphrase cannot be recovered.</strong>
            </div>

            <form onSubmit={handlePassphraseSubmit} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs text-[#C8BFA8] mb-1">Enter Passphrase (min 6 chars)</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={pass1}
                  onChange={(e) => setPass1(e.target.value)}
                  className="w-full min-h-[46px] rounded-xl bg-[#1C1C22] border border-white/10 px-4 text-sm text-[#F3E8D0] focus:border-[#D4A83A] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-[#C8BFA8] mb-1">Re-enter Passphrase to Confirm</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={pass2}
                  onChange={(e) => setPass2(e.target.value)}
                  className="w-full min-h-[46px] rounded-xl bg-[#1C1C22] border border-white/10 px-4 text-sm text-[#F3E8D0] focus:border-[#D4A83A] focus:outline-none"
                />
              </div>
              {passError && <p className="text-xs text-red-400 font-medium">{passError}</p>}

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPassModalOpen(false)}
                  className="min-h-[44px] rounded-xl bg-[#1C1C22] px-4 text-sm text-[#C8BFA8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={passBusy}
                  className="min-h-[44px] rounded-xl bg-[#D4A83A] px-5 text-sm font-bold text-[#0C0C0E] disabled:opacity-50"
                >
                  {passBusy ? 'Deriving Key...' : 'Activate Encryption Key'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Restore from Google Drive Modal */}
      {restoreOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-3xl bg-[#141418] border border-[#D4A83A]/30 p-6 max-h-[88vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-[#D4A83A]">
                  {googleProfile?.email || state.userId}
                </p>
                <h3 className="text-lg font-bold text-[#F3E8D0]">Restore from Google Drive</h3>
              </div>
              <button
                type="button"
                onClick={() => setRestoreOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#8E8778] hover:bg-white/5"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-2 text-xs text-[#8E8778]">
              Backups are decrypted and strictly validated before merging in one atomic transaction. Local data is never deleted and restoring twice creates zero duplicates.
            </p>

            {/* Version List */}
            <div className="mt-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#C8BFA8]">
                  Available Encrypted Versions ({driveVersions.length})
                </span>
                <button
                  type="button"
                  onClick={onRefreshDriveVersions}
                  className="text-xs text-[#D4A83A] hover:underline"
                >
                  Refresh List
                </button>
              </div>

              {driveVersions.length === 0 ? (
                <div className="rounded-xl bg-[#0C0C0E] border border-white/8 p-5 text-center text-xs text-[#8E8778]">
                  No encrypted backups found in your private Google Drive app folder yet.
                </div>
              ) : (
                <div className="max-h-52 overflow-y-auto divide-y divide-white/8 rounded-xl bg-[#0C0C0E] border border-white/8">
                  {driveVersions.map((v) => {
                    const selected = selectedVersion?.id === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setSelectedVersion(v)}
                        className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors ${
                          selected ? 'bg-[#D4A83A]/15 text-[#F3E8D0]' : 'hover:bg-white/[0.03]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#F3E8D0] truncate">{v.name}</p>
                          <p className="font-mono-num text-[11px] text-[#8E8778] mt-0.5">
                            {new Date(v.createdTime).toLocaleString('en-IN')}
                          </p>
                        </div>
                        <span className="font-mono-num text-xs text-[#D4A83A] shrink-0">
                          {formatBytes(v.size)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {restoreSummary ? (
              <div className="mt-5 rounded-2xl bg-emerald-500/12 border border-emerald-500/30 p-4 space-y-2 text-sm">
                <p className="font-bold text-emerald-300">Restore &amp; Merge Completed Successfully</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono-num text-xs">
                  <div>Added: <strong className="text-[#F3E8D0]">{restoreSummary.added}</strong></div>
                  <div>Updated: <strong className="text-[#F3E8D0]">{restoreSummary.updated}</strong></div>
                  <div>Skipped: <strong className="text-[#F3E8D0]">{restoreSummary.skipped}</strong></div>
                  <div>Conflicts: <strong className="text-amber-300">{restoreSummary.conflicts.length}</strong></div>
                </div>
                {restoreSummary.conflicts.length > 0 && (
                  <div className="pt-2 text-xs text-amber-200 space-y-1">
                    {restoreSummary.conflicts.map((c) => (
                      <p key={c.id}>• {c.entityType} {c.id.slice(0, 8)}: {c.reason}</p>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={handleExecuteDriveRestore} className="mt-4 space-y-3">
                <div>
                  <label className="block text-xs text-[#C8BFA8] mb-1">Backup Passphrase</label>
                  <input
                    type="password"
                    required
                    value={restorePassphrase}
                    onChange={(e) => setRestorePassphrase(e.target.value)}
                    placeholder="Enter passphrase used when creating backup"
                    className="w-full min-h-[46px] rounded-xl bg-[#1C1C22] border border-white/10 px-4 text-sm text-[#F3E8D0] focus:border-[#D4A83A] focus:outline-none"
                  />
                </div>
                {restoreError && <p className="text-xs text-red-400 font-medium">{restoreError}</p>}
                <button
                  type="submit"
                  disabled={isRestoring || !selectedVersion}
                  className="w-full min-h-[48px] rounded-xl bg-[#D4A83A] text-sm font-bold text-[#0C0C0E] hover:bg-[#E7BE58] disabled:opacity-40"
                >
                  {isRestoring ? 'Downloading, Decrypting & Merging...' : 'Decrypt, Validate & Merge'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Confirmation Dialogs */}

      <ConfirmDialog
        open={confirmDisconnectDrive}
        tone="danger"
        title="Disconnect Google Drive Backup?"
        message="This will stop syncing backups to your Google Drive app folder and clear the active Drive access token from memory. Existing local data and previously uploaded Drive files will not be deleted."
        confirmLabel="Disconnect Drive"
        onConfirm={() => {
          onDisconnectDrive();
          setConfirmDisconnectDrive(false);
          setStatusMsg({ tone: 'ok', text: 'Google Drive backup disconnected. Local data preserved.' });
        }}
        onCancel={() => setConfirmDisconnectDrive(false)}
      />

      <ConfirmDialog
        open={confirmBackupUpload}
        title="Upload Encrypted Backup to Google Drive?"
        message="This will encrypt your full ledger snapshot with AES-256-GCM, upload it as a new verified file in your hidden Google Drive app folder, and prune backups older than the newest 10 verified versions."
        confirmLabel="Encrypt & Upload Now"
        onConfirm={async () => {
          setConfirmBackupUpload(false);
          try {
            await onBackupNow();
            setStatusMsg({
              tone: 'ok',
              text: 'Encrypted backup uploaded and verified (size + SHA-256 matched).',
            });
          } catch (err) {
            setStatusMsg({
              tone: 'err',
              text: err instanceof Error ? err.message : 'Backup failed. Local data is safe.',
            });
          }
        }}
        onCancel={() => setConfirmBackupUpload(false)}
      />
    </div>
  );
};
