import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Home,
  IndianRupee,
  Plus,
  Settings,
  Users,
} from 'lucide-react';
import type {
  BackupMergeResult,
  ComputedInstallment,
  Customer,
  DriveBackupVersion,
  LedgerDatabaseState,
  Loan,
} from './types/ledger';
import {
  addCustomerWithLoan,
  addRouteArea,
  deleteAllDemoCustomers,
  deleteCustomerPermanent,
  deleteRouteArea,
  loadUserDatabase,
  LOCAL_OFFLINE_USER_ID,
  recordPayment,
  restoreVoidedPayment,
  saveUserDatabase,
  toggleCustomerInactive,
  updateCustomerProfile,
  updateRouteArea,
  voidPayment,
} from './db/storage';
import {
  base64ToBytes,
  createPerAccountSaltB64,
  decryptBackupEnvelope,
  deriveBackupKey,
  generateUUID,
  mergeBackupIntoState,
  PBKDF2_BACKUP_ITERATIONS,
  validateBackupSnapshot,
} from './engine/cryptoBackup';
import {
  authorizeDriveAppDataScope,
  clearDriveAccessToken,
  DrivePermissionError,
  getCachedDriveAccessToken,
  performVerifiedDriveBackup,
  realGoogleDriveTransport,
  signInWithGoogleIdentity,
  signOutGoogleAccount,
  subscribeAuthState,
  type GoogleAccountProfile,
} from './services/googleDrive';
import { SplashScreen } from './components/SplashScreen';
import { AuthLockScreen } from './components/AuthLockScreen';
import { DashboardView } from './components/DashboardView';
import { CollectionsView, type CollectionViewMode } from './components/CollectionsView';
import { CustomersView } from './components/CustomersView';
import { CustomerLedgerView } from './components/CustomerLedgerView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { AddCustomerModal } from './components/AddCustomerModal';
import { PaymentSheetModal } from './components/PaymentSheetModal';
import { BrandEmblem } from './components/BrandEmblem';
import { OfflineIndicator } from './components/PWAInstallButton';

type NavTab = 'HOME' | 'COLLECT' | 'CUSTOMERS' | 'REPORTS' | 'SETTINGS';

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [activeUserId, setActiveUserId] = useState<string>(LOCAL_OFFLINE_USER_ID);
  const [googleProfile, setGoogleProfile] = useState<GoogleAccountProfile | null>(null);
  const [hasDriveToken, setHasDriveToken] = useState(false);

  const [dbState, setDbState] = useState<LedgerDatabaseState | null>(null);
  const [unlocked, setUnlocked] = useState(true);
  const [settingUpPin, setSettingUpPin] = useState(false);

  const [navTab, setNavTab] = useState<NavTab>('HOME');
  const [collectSection, setCollectSection] = useState<CollectionViewMode>('HUB');
  const [selectedLedgerCustomerId, setSelectedLedgerCustomerId] = useState<string | null>(null);
  const [addCustomerOpen, setAddCustomerOpen] = useState(false);

  const [paymentModalContext, setPaymentModalContext] = useState<{
    customer: Customer;
    loan: Loan;
    computed: ComputedInstallment;
  } | null>(null);

  const sessionBackupKeyRef = useRef<CryptoKey | null>(null);
  const [hasSessionBackupKey, setHasSessionBackupKey] = useState(false);
  const [driveVersions, setDriveVersions] = useState<DriveBackupVersion[]>([]);
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3400);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setShowSplash(false), 750);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const unsub = subscribeAuthState((profile, driveTokenPresent) => {
      setGoogleProfile(profile);
      setHasDriveToken(driveTokenPresent);
      if (profile) {
        setActiveUserId(profile.uid);
      } else {
        setActiveUserId(LOCAL_OFFLINE_USER_ID);
      }
      sessionBackupKeyRef.current = null;
      setHasSessionBackupKey(false);
      setDriveVersions([]);
    });
    return unsub;
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { state: loaded } = await loadUserDatabase(activeUserId, { seedDemoIfEmpty: false });
      if (cancelled) return;
      // Remove any pre-existing [Demo] accounts automatically while keeping real customers intact
      const state = loaded.customers.some((c) => c.isDemo)
        ? deleteAllDemoCustomers(loaded)
        : loaded;
      if (state !== loaded) {
        await saveUserDatabase(state);
      }
      setDbState(state);
      setSelectedLedgerCustomerId(null);
      setPaymentModalContext(null);
      const needsOnboarding =
        !state.settings.accountSetupComplete || !state.settings.pinHash || !state.settings.pinSalt;
      if (needsOnboarding) {
        setSettingUpPin(false);
        setUnlocked(false);
      } else if (state.settings.appLockEnabled) {
        setSettingUpPin(false);
        setUnlocked(false);
      } else {
        setSettingUpPin(false);
        setUnlocked(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeUserId]);

  const commitState = useCallback(async (next: LedgerDatabaseState) => {
    setDbState(next);
    await saveUserDatabase(next);
  }, []);

  const runDriveBackup = useCallback(
    async (currentState: LedgerDatabaseState, silent = false) => {
      const token = getCachedDriveAccessToken();
      const key = sessionBackupKeyRef.current;

      if (!token) {
        const updated: LedgerDatabaseState = {
          ...currentState,
          settings: {
            ...currentState.settings,
            backupStatus: 'NEEDS_PERMISSION',
            lastBackupError: 'Drive permission needed',
          },
        };
        await commitState(updated);
        if (!silent) throw new Error('Google Drive permission needed. Please authorize Drive access.');
        return;
      }

      if (!key) {
        if (!silent) throw new Error('Enter your backup passphrase first to unlock encryption.');
        return;
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const offlineState: LedgerDatabaseState = {
          ...currentState,
          settings: {
            ...currentState.settings,
            backupStatus: 'PENDING',
          },
        };
        await commitState(offlineState);
        if (!silent) throw new Error('You are offline. Changes are saved locally and queued as Pending.');
        return;
      }

      setIsBackingUp(true);
      try {
        const saltB64 = currentState.settings.backupPassphraseSalt || createPerAccountSaltB64();
        const res = await performVerifiedDriveBackup({
          state: currentState,
          passphraseOrKey: key,
          saltB64,
          token,
          iterations: PBKDF2_BACKUP_ITERATIONS,
          allowPrune: true,
        });
        setDriveVersions(res.remainingVersions);

        const nowIso = new Date().toISOString();
        const syncedState: LedgerDatabaseState = {
          ...currentState,
          auditLogs: [
            {
              id: generateUUID(),
              timestamp: nowIso,
              action: 'BACKUP_UPLOAD',
              entityType: 'BACKUP',
              entityId: res.uploaded.id,
              summary: `Verified encrypted Drive backup (${res.uploaded.name}, ${res.uploaded.size} bytes)`,
            },
            ...currentState.auditLogs,
          ],
          settings: {
            ...currentState.settings,
            backupPassphraseSalt: saltB64,
            backupStatus: 'SUCCESSFUL',
            lastBackupAt: nowIso,
            lastBackupError: undefined,
            lastBackedUpChangeCount: currentState.settings.pendingChangesCount,
          },
        };
        await commitState(syncedState);
        if (!silent) showToast('Encrypted backup verified on Google Drive');
      } catch (err) {
        const isPerm = err instanceof DrivePermissionError;
        if (isPerm) setHasDriveToken(false);
        const failState: LedgerDatabaseState = {
          ...currentState,
          settings: {
            ...currentState.settings,
            backupStatus: isPerm ? 'NEEDS_PERMISSION' : 'FAILED',
            lastBackupError: err instanceof Error ? err.message : 'Backup failed',
          },
        };
        await commitState(failState);
        if (!silent) throw err;
      } finally {
        setIsBackingUp(false);
      }
    },
    [commitState, showToast]
  );

  useEffect(() => {
    if (!dbState) return;
    const hasPending =
      (dbState.settings.pendingChangesCount || 0) > (dbState.settings.lastBackedUpChangeCount || 0);
    if (
      !dbState.settings.autoBackupEnabled ||
      !dbState.settings.driveConnected ||
      !hasDriveToken ||
      !hasSessionBackupKey ||
      !hasPending
    ) {
      return;
    }

    const timer = setTimeout(() => {
      runDriveBackup(dbState, true).catch(() => {});
    }, 3500);

    return () => clearTimeout(timer);
  }, [dbState, hasDriveToken, hasSessionBackupKey, runDriveBackup]);

  useEffect(() => {
    const triggerOnReconnectOrResume = () => {
      if (
        dbState &&
        navigator.onLine &&
        dbState.settings.autoBackupEnabled &&
        dbState.settings.driveConnected &&
        hasDriveToken &&
        hasSessionBackupKey &&
        dbState.settings.pendingChangesCount > dbState.settings.lastBackedUpChangeCount
      ) {
        runDriveBackup(dbState, true).catch(() => {});
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') triggerOnReconnectOrResume();
    };
    window.addEventListener('online', triggerOnReconnectOrResume);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('online', triggerOnReconnectOrResume);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [dbState, hasDriveToken, hasSessionBackupKey, runDriveBackup]);

  if (showSplash || !dbState) {
    return <SplashScreen onContinue={() => setShowSplash(false)} />;
  }

  const needsOnboarding =
    !dbState.settings.accountSetupComplete ||
    !dbState.settings.pinHash ||
    !dbState.settings.pinSalt;

  if (!unlocked || settingUpPin || needsOnboarding) {
    const authMode = settingUpPin ? 'SETUP_PIN' : needsOnboarding ? 'ONBOARDING' : 'UNLOCK';
    return (
      <AuthLockScreen
        mode={authMode}
        storedPinHash={dbState.settings.pinHash}
        storedPinSalt={dbState.settings.pinSalt}
        biometricEnabled={dbState.settings.biometricEnabled}
        googleProfile={googleProfile}
        accountHolderName={dbState.settings.accountHolderName}
        businessName={dbState.settings.businessName}
        email={dbState.settings.email}
        mobileNumber={dbState.settings.mobileNumber}
        onUnlockSuccess={() => {
          setUnlocked(true);
          setSettingUpPin(false);
          setNavTab('HOME');
        }}
        onCompleteOnboarding={async (payload) => {
          const next: LedgerDatabaseState = {
            ...dbState,
            auditLogs: [
              {
                id: generateUUID(),
                timestamp: new Date().toISOString(),
                action: 'ACCOUNT_CHANGE',
                entityType: 'ACCOUNT',
                entityId: dbState.userId,
                summary: `Created account for ${payload.accountHolderName} (${payload.mobileNumber}, ${payload.email})`,
              },
              ...dbState.auditLogs,
            ],
            settings: {
              ...dbState.settings,
              accountHolderName: payload.accountHolderName,
              businessName: payload.businessName,
              mobileNumber: payload.mobileNumber,
              email: payload.email,
              pinHash: payload.pinHash,
              pinSalt: payload.pinSalt,
              appLockEnabled: true,
              accountSetupComplete: true,
            },
          };
          await commitState(next);
          setNavTab('HOME');
          showToast(`Welcome, ${payload.accountHolderName}! Account created.`);
        }}
        onSetPin={async (hashHex, saltHex) => {
          const next: LedgerDatabaseState = {
            ...dbState,
            auditLogs: [
              {
                id: generateUUID(),
                timestamp: new Date().toISOString(),
                action: 'PIN_CHANGE',
                entityType: 'SECURITY',
                entityId: dbState.userId,
                summary: 'Updated 4-digit security PIN (salted PBKDF2-SHA256 hash)',
              },
              ...dbState.auditLogs,
            ],
            settings: {
              ...dbState.settings,
              pinHash: hashHex,
              pinSalt: saltHex,
              appLockEnabled: true,
            },
          };
          await commitState(next);
          showToast('4-digit security PIN saved');
        }}
        onGoogleSignIn={async () => {
          const profile = await signInWithGoogleIdentity();
          setGoogleProfile(profile);
          setActiveUserId(profile.uid);
          return profile;
        }}
        onSkipToOffline={
          settingUpPin && dbState.settings.pinHash ? () => setSettingUpPin(false) : undefined
        }
      />
    );
  }

  const navItems: Array<{
    id: NavTab;
    label: string;
    tamil: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'HOME', label: 'Home', tamil: 'முகப்பு', icon: Home },
    { id: 'COLLECT', label: 'Collect', tamil: 'வசூல்', icon: IndianRupee },
    { id: 'CUSTOMERS', label: 'Customers', tamil: 'வாடிக்கை', icon: Users },
    { id: 'REPORTS', label: 'Reports', tamil: 'அறிக்கை', icon: BarChart3 },
    { id: 'SETTINGS', label: 'Settings', tamil: 'அமைப்பு', icon: Settings },
  ];

  const handleOpenLedger = (customerId: string) => {
    setSelectedLedgerCustomerId(customerId);
    setNavTab('CUSTOMERS');
  };

  return (
    <div className="min-h-screen bg-[#070709] text-[#F3E8D0] flex">
      <OfflineIndicator />

      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-64 xl:w-72 shrink-0 flex-col border-r border-[#D4A83A]/15 bg-[#0D0D11] sticky top-0 h-screen p-5">
        <div className="flex items-center gap-3 px-1 py-1">
          <BrandEmblem size="sm" />
          <div className="min-w-0">
            <h1 className="text-base font-bold text-[#F0CB6B] whitespace-nowrap">Micro Finance</h1>
            <p className="text-xs text-[#C8BFA8]">தினசரி பேரேடு</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setAddCustomerOpen(true)}
          className="mt-5 min-h-[48px] w-full flex items-center justify-center gap-2 rounded-xl btn-gold-metallic px-4 text-sm font-bold"
        >
          <Plus className="h-4 w-4" strokeWidth={2.5} />
          Add Customer
        </button>

        <nav className="mt-5 flex-1 space-y-1.5" aria-label="Main Navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = navTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setNavTab(item.id);
                  if (item.id === 'COLLECT') setCollectSection('HUB');
                  if (item.id !== 'CUSTOMERS') setSelectedLedgerCustomerId(null);
                }}
                className={`w-full min-h-[48px] flex items-center justify-between rounded-xl px-4 text-sm font-semibold transition-colors ${
                  active
                    ? 'bg-[#D4A83A]/16 text-[#F0CB6B] border border-[#D4A83A]/35'
                    : 'text-[#C8BFA8] hover:bg-white/[0.04] hover:text-[#F3E8D0]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-5 w-5 shrink-0" />
                  <span>{item.label}</span>
                </span>
                <span className="text-[11px] font-normal opacity-75">{item.tamil}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-3 pt-4 border-t border-white/8">
          <div className="px-1 text-xs text-[#8E8778]">
            <p className="truncate font-medium text-[#C8BFA8]">
              {dbState.settings.accountHolderName || googleProfile?.displayName || 'Account Owner'}
            </p>
            <p className="truncate text-[11px] text-[#D4A83A]">
              {dbState.settings.email || googleProfile?.email || 'Offline Local Ledger'}
            </p>
            <p className="mt-0.5">
              {dbState.customers.length} accounts ·{' '}
              {dbState.payments.filter((p) => p.status === 'ACTIVE').length} receipts
            </p>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact Mobile Top Header */}
        <header className="lg:hidden sticky top-0 z-30 h-[56px] flex items-center justify-between gap-2 px-4 bg-[#070709]/95 backdrop-blur-md border-b border-[#D4A83A]/15">
          <div className="flex items-center gap-2 min-w-0">
            <BrandEmblem size="sm" />
            <span className="text-base font-bold text-[#F0CB6B] whitespace-nowrap truncate">
              Micro Finance
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setAddCustomerOpen(true)}
              className="min-h-[38px] inline-flex items-center gap-1 rounded-xl btn-gold-metallic px-3 text-xs font-bold whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" strokeWidth={2.5} />
              New
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-24 lg:pb-10">
          {navTab === 'HOME' && (
            <DashboardView
              state={dbState}
              onAddCustomer={() => setAddCustomerOpen(true)}
              onNavigateCollect={(section) => {
                setCollectSection(section);
                setNavTab('COLLECT');
              }}
              onNavigateReports={() => setNavTab('REPORTS')}
              onOpenLedger={handleOpenLedger}
              onRecordRowPayment={(ctx) => setPaymentModalContext(ctx)}
              onOpenBackupSettings={() => setNavTab('SETTINGS')}
              onTriggerBackupNow={() => {
                if (!hasSessionBackupKey || !hasDriveToken) {
                  setNavTab('SETTINGS');
                  showToast('Open Settings to unlock passphrase or authorize Google Drive');
                  return;
                }
                runDriveBackup(dbState, false).catch((err) => {
                  showToast(err instanceof Error ? err.message : 'Backup failed');
                });
              }}
              isBackingUp={isBackingUp}
            />
          )}

          {navTab === 'COLLECT' && (
            <CollectionsView
              state={dbState}
              activeSection={collectSection}
              onChangeSection={setCollectSection}
              onOpenCustomersDirectory={() => {
                setSelectedLedgerCustomerId(null);
                setNavTab('CUSTOMERS');
              }}
              onRecordRowPayment={(ctx) => setPaymentModalContext(ctx)}
              onBatchMarkCollected={async (items) => {
                let nextState = dbState;
                for (const item of items) {
                  const res = recordPayment(nextState, {
                    ...item,
                    remark: 'Weekly batch collected',
                  });
                  nextState = res.nextState;
                }
                await commitState(nextState);
                showToast(`Marked ${items.length} weekly collection(s) as collected`);
              }}
              onOpenLedger={handleOpenLedger}
              onAddRoute={async (name, area) => {
                const { nextState } = addRouteArea(dbState, name, area);
                await commitState(nextState);
                showToast(`Added area "${name}"`);
              }}
              onUpdateRoute={async (id, name, area) => {
                await commitState(updateRouteArea(dbState, id, name, area));
                showToast(`Updated area "${name}"`);
              }}
              onDeleteRoute={async (id) => {
                await commitState(deleteRouteArea(dbState, id));
                showToast('Area removed');
              }}
            />
          )}

          {navTab === 'CUSTOMERS' &&
            (selectedLedgerCustomerId ? (
              <CustomerLedgerView
                state={dbState}
                customerId={selectedLedgerCustomerId}
                onBack={() => setSelectedLedgerCustomerId(null)}
                onSelectInstallment={(ctx) => setPaymentModalContext(ctx)}
              />
            ) : (
              <CustomersView
                state={dbState}
                onAddCustomer={() => setAddCustomerOpen(true)}
                onOpenLedger={(id) => setSelectedLedgerCustomerId(id)}
                onUpdateCustomer={async (id, updates) => {
                  await commitState(updateCustomerProfile(dbState, id, updates));
                  showToast('Customer details updated');
                }}
                onToggleInactive={async (id, makeInactive) => {
                  await commitState(toggleCustomerInactive(dbState, id, makeInactive));
                  showToast(
                    makeInactive ? 'Account marked inactive (history kept)' : 'Account reactivated'
                  );
                }}
                onDeleteCustomer={async (id) => {
                  const target = dbState.customers.find((c) => c.id === id);
                  await commitState(deleteCustomerPermanent(dbState, id));
                  if (selectedLedgerCustomerId === id) setSelectedLedgerCustomerId(null);
                  showToast(
                    target ? `Deleted #${target.customerNo} ${target.name}` : 'Customer deleted'
                  );
                }}
                onSetupPinClick={() => setSettingUpPin(true)}
              />
            ))}

          {navTab === 'REPORTS' && (
            <ReportsView state={dbState} onOpenLedger={handleOpenLedger} />
          )}

          {navTab === 'SETTINGS' && (
            <SettingsView
              state={dbState}
              googleProfile={googleProfile}
              hasDriveToken={hasDriveToken}
              hasSessionBackupKey={hasSessionBackupKey}
              driveVersions={driveVersions}
              isBackingUp={isBackingUp}
              isRestoring={isRestoring}
              onSignInGoogle={async () => {
                const profile = await signInWithGoogleIdentity();
                setGoogleProfile(profile);
                setActiveUserId(profile.uid);
                showToast(`Signed in as ${profile.email}`);
              }}
              onSignOutGoogle={async () => {
                await signOutGoogleAccount();
                setGoogleProfile(null);
                setHasDriveToken(false);
                setActiveUserId(LOCAL_OFFLINE_USER_ID);
                showToast('Signed out — switched to isolated offline ledger');
              }}
              onSaveAccountProfile={async (profile) => {
                await commitState({
                  ...dbState,
                  settings: {
                    ...dbState.settings,
                    accountHolderName: profile.accountHolderName,
                    businessName: profile.businessName,
                    mobileNumber: profile.mobileNumber,
                    email: profile.email,
                  },
                });
              }}
              onConnectDrive={async () => {
                const { profile } = await authorizeDriveAppDataScope(googleProfile?.email);
                setGoogleProfile(profile);
                setHasDriveToken(true);
                const targetDb =
                  profile.uid === dbState.userId
                    ? dbState
                    : (await loadUserDatabase(profile.uid, { seedDemoIfEmpty: false })).state;
                setActiveUserId(profile.uid);

                const connected: LedgerDatabaseState = {
                  ...targetDb,
                  auditLogs: [
                    {
                      id: generateUUID(),
                      timestamp: new Date().toISOString(),
                      action: 'ACCOUNT_CHANGE',
                      entityType: 'ACCOUNT',
                      entityId: profile.uid,
                      summary: `Connected Google Drive AppData backup for ${profile.email}`,
                    },
                    ...targetDb.auditLogs,
                  ],
                  settings: {
                    ...targetDb.settings,
                    driveConnected: true,
                    backupStatus:
                      targetDb.settings.pendingChangesCount > targetDb.settings.lastBackedUpChangeCount
                        ? 'PENDING'
                        : 'IDLE',
                    lastBackupError: undefined,
                  },
                };
                await commitState(connected);

                const token = getCachedDriveAccessToken();
                if (token) {
                  try {
                    const list = await realGoogleDriveTransport.listFiles(token);
                    setDriveVersions(list);
                  } catch {
                    // ignore initial list failure
                  }
                }
              }}
              onDisconnectDrive={async () => {
                clearDriveAccessToken();
                setHasDriveToken(false);
                sessionBackupKeyRef.current = null;
                setHasSessionBackupKey(false);
                await commitState({
                  ...dbState,
                  auditLogs: [
                    {
                      id: generateUUID(),
                      timestamp: new Date().toISOString(),
                      action: 'ACCOUNT_CHANGE',
                      entityType: 'ACCOUNT',
                      entityId: dbState.userId,
                      summary: 'Disconnected Google Drive backup',
                    },
                    ...dbState.auditLogs,
                  ],
                  settings: {
                    ...dbState.settings,
                    driveConnected: false,
                    autoBackupEnabled: false,
                    backupStatus: 'IDLE',
                  },
                });
              }}
              onToggleAutoBackup={async (enabled) => {
                await commitState({
                  ...dbState,
                  settings: { ...dbState.settings, autoBackupEnabled: enabled },
                });
              }}
              onUnlockOrSetPassphrase={async (passphrase, isNew) => {
                const saltB64 =
                  isNew || !dbState.settings.backupPassphraseSalt
                    ? createPerAccountSaltB64()
                    : dbState.settings.backupPassphraseSalt;
                const derivedKey = await deriveBackupKey(
                  passphrase,
                  base64ToBytes(saltB64),
                  PBKDF2_BACKUP_ITERATIONS
                );
                sessionBackupKeyRef.current = derivedKey;
                setHasSessionBackupKey(true);
                if (saltB64 !== dbState.settings.backupPassphraseSalt) {
                  await commitState({
                    ...dbState,
                    settings: { ...dbState.settings, backupPassphraseSalt: saltB64 },
                  });
                }
              }}
              onBackupNow={async () => {
                await runDriveBackup(dbState, false);
              }}
              onRefreshDriveVersions={async () => {
                const token = getCachedDriveAccessToken();
                if (!token) throw new Error('Authorize Google Drive access first.');
                try {
                  const list = await realGoogleDriveTransport.listFiles(token);
                  setDriveVersions(list);
                } catch (err) {
                  if (err instanceof DrivePermissionError) {
                    setHasDriveToken(false);
                    await commitState({
                      ...dbState,
                      settings: { ...dbState.settings, backupStatus: 'NEEDS_PERMISSION' },
                    });
                  }
                  throw err;
                }
              }}
              onRestoreDriveVersion={async (version, passphrase): Promise<BackupMergeResult> => {
                const token = getCachedDriveAccessToken();
                if (!token) throw new Error('Authorize Google Drive access first.');
                setIsRestoring(true);
                try {
                  const raw = await realGoogleDriveTransport.downloadFile(token, version.id);
                  const { snapshot } = await decryptBackupEnvelope(raw, passphrase);
                  const validation = validateBackupSnapshot(snapshot, dbState.userId);
                  if (!validation.valid) {
                    throw new Error(`Backup validation failed: ${validation.errors[0]}`);
                  }
                  const mergeRes = mergeBackupIntoState(dbState, snapshot);
                  const finalState: LedgerDatabaseState = {
                    ...mergeRes.mergedState,
                    auditLogs: [
                      {
                        id: generateUUID(),
                        timestamp: new Date().toISOString(),
                        action: 'BACKUP_RESTORE',
                        entityType: 'BACKUP',
                        entityId: version.id,
                        summary: `Restored Drive backup ${version.name} (+${mergeRes.summary.added} added, ${mergeRes.summary.updated} updated, ${mergeRes.summary.conflicts.length} conflicts)`,
                      },
                      ...mergeRes.mergedState.auditLogs,
                    ],
                  };
                  await commitState(finalState);
                  showToast('Drive backup validated and merged safely');
                  return mergeRes;
                } finally {
                  setIsRestoring(false);
                }
              }}
              onRestoreLocalFile={async (fileContent): Promise<BackupMergeResult> => {
                let parsed: LedgerDatabaseState;
                try {
                  parsed = JSON.parse(fileContent) as LedgerDatabaseState;
                } catch {
                  throw new Error('Selected file is not valid JSON.');
                }
                const expectedUid =
                  parsed.userId === LOCAL_OFFLINE_USER_ID || parsed.userId === dbState.userId
                    ? parsed.userId
                    : dbState.userId;
                const validation = validateBackupSnapshot(parsed, expectedUid);
                if (!validation.valid) {
                  throw new Error(`Invalid backup file: ${validation.errors[0]}`);
                }
                const mergeRes = mergeBackupIntoState(dbState, { ...parsed, userId: dbState.userId });
                const finalState: LedgerDatabaseState = {
                  ...mergeRes.mergedState,
                  auditLogs: [
                    {
                      id: generateUUID(),
                      timestamp: new Date().toISOString(),
                      action: 'BACKUP_RESTORE',
                      entityType: 'BACKUP',
                      entityId: 'local-json',
                      summary: `Merged local JSON backup (+${mergeRes.summary.added} added, ${mergeRes.summary.updated} updated)`,
                    },
                    ...mergeRes.mergedState.auditLogs,
                  ],
                };
                await commitState(finalState);
                return mergeRes;
              }}
              onSetupPinClick={() => setSettingUpPin(true)}
              onToggleAppLock={async (enabled) => {
                await commitState({
                  ...dbState,
                  settings: { ...dbState.settings, appLockEnabled: enabled },
                });
              }}
              onToggleBiometric={async (enabled) => {
                await commitState({
                  ...dbState,
                  settings: { ...dbState.settings, biometricEnabled: enabled },
                });
              }}
              onLockNow={() => setUnlocked(false)}
            />
          )}
        </main>

        {/* Mobile Fixed Bottom Navigation */}
        <nav
          aria-label="Bottom Navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-[#0D0D11]/95 backdrop-blur-md border-t border-[#D4A83A]/15 grid grid-cols-5 items-center"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = navTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setNavTab(item.id);
                  if (item.id === 'COLLECT') setCollectSection('HUB');
                  if (item.id !== 'CUSTOMERS') setSelectedLedgerCustomerId(null);
                }}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? 'text-[#F0CB6B]' : 'text-[#8E8778] hover:text-[#F3E8D0]'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Add Customer 3-Step Setup Wizard */}
      <AddCustomerModal
        open={addCustomerOpen}
        nextCustomerSeq={dbState.nextCustomerSeq}
        routes={dbState.routes}
        onClose={() => setAddCustomerOpen(false)}
        onQuickAddRoute={(name, area) => {
          const { nextState, route } = addRouteArea(dbState, name, area);
          commitState(nextState);
          return route;
        }}
        onSave={async (data) => {
          const { nextState, customer } = addCustomerWithLoan(dbState, data);
          await commitState(nextState);
          showToast(`Added #${customer.customerNo} ${customer.name}`);
          setSelectedLedgerCustomerId(customer.id);
          setNavTab('CUSTOMERS');
        }}
      />

      {/* Payment & Void Modal */}
      <PaymentSheetModal
        open={Boolean(paymentModalContext)}
        customer={paymentModalContext?.customer ?? null}
        loan={paymentModalContext?.loan ?? null}
        computed={paymentModalContext?.computed ?? null}
        onClose={() => setPaymentModalContext(null)}
        onOpenLedger={handleOpenLedger}
        onRecordPayment={async (input) => {
          const { nextState } = recordPayment(dbState, input);
          await commitState(nextState);
          showToast(`Recorded ₹${input.amount.toLocaleString('en-IN')} locally`);
        }}
        onVoidPayment={async (paymentId, reason) => {
          const nextState = voidPayment(dbState, paymentId, reason);
          await commitState(nextState);
          if (paymentModalContext) {
            const inst = paymentModalContext.computed.installment;
            const loanPayments = nextState.payments.filter(
              (p) => p.loanId === paymentModalContext.loan.id && p.installmentId === inst.id
            );
            const active = loanPayments.filter((p) => p.status === 'ACTIVE');
            const voided = loanPayments.filter((p) => p.status === 'VOIDED');
            const received = active.reduce((s, p) => s + p.amount, 0);
            const pending = Math.max(0, inst.expectedAmount - received);
            setPaymentModalContext({
              ...paymentModalContext,
              computed: {
                ...paymentModalContext.computed,
                received,
                pending,
                activePayments: active,
                voidedPayments: voided,
              },
            });
          }
          showToast('Payment voided and logged in audit trail');
        }}
        onRestorePayment={async (paymentId) => {
          const nextState = restoreVoidedPayment(dbState, paymentId);
          await commitState(nextState);
          setPaymentModalContext(null);
          showToast('Voided payment restored');
        }}
      />

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-6 right-4 left-4 sm:left-auto sm:max-w-sm z-50 rounded-2xl bg-[#1A1A20] border border-[#F0CB6B]/45 px-4 py-3 text-sm font-medium text-[#F3E8D0] shadow-2xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
