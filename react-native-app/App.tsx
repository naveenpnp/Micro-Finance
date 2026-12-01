import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  addCustomerWithLoan,
  addRouteArea,
  deleteCustomerPermanent,
  deleteRouteArea,
  loadDatabase,
  recordPayment,
  restoreVoidedPayment,
  saveDatabase,
  toggleCustomerInactive,
  updateCustomerProfile,
  updateRouteArea,
  voidPayment,
} from './src/db/storage';
import { getTodayISO } from './src/engine/calculations';
import { COLORS } from './src/theme';
import type {
  ComputedInstallment,
  Customer,
  LedgerDatabaseState,
  Loan,
} from './src/types/ledger';
import { SplashScreen } from './src/screens/SplashScreen';
import { AuthLockScreen } from './src/screens/AuthLockScreen';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { CollectionsScreen, type CollectionMode } from './src/screens/CollectionsScreen';
import { CustomersScreen } from './src/screens/CustomersScreen';
import { CustomerLedgerScreen } from './src/screens/CustomerLedgerScreen';
import { ReportsScreen } from './src/screens/ReportsScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { AddCustomerFlowModal } from './src/screens/AddCustomerFlowModal';
import { PaymentSheetModal } from './src/screens/PaymentSheetModal';

type NavTab = 'HOME' | 'COLLECT' | 'CUSTOMERS' | 'REPORTS' | 'SETTINGS';

export default function App() {
  const [db, setDb] = useState<LedgerDatabaseState | null>(null);
  const [showSplash, setShowSplash] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  const [settingUpPin, setSettingUpPin] = useState(false);

  const [navTab, setNavTab] = useState<NavTab>('HOME');
  const [collectMode, setCollectMode] = useState<CollectionMode>('HUB');
  const [ledgerCustomerId, setLedgerCustomerId] = useState<string | null>(null);
  const [addCustomerOpen, setAddCustomerOpen] = useState(false);
  const [paymentContext, setPaymentContext] = useState<{
    customer: Customer;
    loan: Loan;
    computed: ComputedInstallment;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const loaded = await loadDatabase();
      if (!mounted) return;
      setDb(loaded);
      const needsOnboarding =
        !loaded.settings.accountSetupComplete ||
        !loaded.settings.pinHash ||
        !loaded.settings.pinSalt;
      if (needsOnboarding) {
        setSettingUpPin(false);
        setUnlocked(false);
      } else {
        setSettingUpPin(false);
        setUnlocked(!loaded.settings.pinEnabled);
      }
      setTimeout(() => {
        if (mounted) setShowSplash(false);
      }, 1200);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const commitState = useCallback((next: LedgerDatabaseState) => {
    setDb(next);
    void saveDatabase(next);
  }, []);

  if (!db || showSplash) {
    return (
      <SafeAreaProvider>
        <StatusBar style="light" backgroundColor={COLORS.bgCanvas} />
        <SplashScreen
          businessName={db?.settings.businessName || 'Micro Finance'}
          onContinue={() => setShowSplash(false)}
        />
      </SafeAreaProvider>
    );
  }

  const needsOnboarding =
    !db.settings.accountSetupComplete || !db.settings.pinHash || !db.settings.pinSalt;

  if (settingUpPin || needsOnboarding || (!unlocked && db.settings.pinEnabled)) {
    const authMode = settingUpPin ? 'SETUP' : needsOnboarding ? 'ONBOARDING' : 'UNLOCK';
    return (
      <SafeAreaProvider>
        <StatusBar style="light" backgroundColor={COLORS.bgCanvas} />
        <AuthLockScreen
          settings={db.settings}
          mode={authMode}
          onUnlocked={() => {
            setUnlocked(true);
            setNavTab('HOME');
          }}
          onCompleteOnboarding={(payload) => {
            commitState({
              ...db,
              settings: {
                ...db.settings,
                accountHolderName: payload.accountHolderName,
                businessName: payload.businessName,
                ownerMobile: payload.ownerMobile,
                ownerEmail: payload.ownerEmail,
                accountSetupComplete: true,
                pinEnabled: true,
                pinHash: payload.pinHash,
                pinSalt: payload.pinSalt,
                biometricEnabled: payload.biometricEnabled,
              },
            });
            setSettingUpPin(false);
            setUnlocked(true);
            setNavTab('HOME');
            showToast(`Welcome, ${payload.accountHolderName}! Account created.`);
          }}
          onPinConfigured={({ ownerMobile, pinHash, pinSalt, biometricEnabled }) => {
            commitState({
              ...db,
              settings: {
                ...db.settings,
                ownerMobile: ownerMobile || db.settings.ownerMobile,
                pinEnabled: true,
                pinHash,
                pinSalt,
                biometricEnabled,
              },
            });
            setSettingUpPin(false);
            setUnlocked(true);
            showToast('4-digit PIN lock saved');
          }}
        />
      </SafeAreaProvider>
    );
  }

  const tabs: Array<{ id: NavTab; label: string; icon: keyof typeof Ionicons.glyphMap }> = [
    { id: 'HOME', label: 'Home', icon: 'home-outline' },
    { id: 'COLLECT', label: 'Collect', icon: 'wallet-outline' },
    { id: 'CUSTOMERS', label: 'Customers', icon: 'people-outline' },
    { id: 'REPORTS', label: 'Reports', icon: 'bar-chart-outline' },
    { id: 'SETTINGS', label: 'Settings', icon: 'settings-outline' },
  ];

  return (
    <SafeAreaProvider>
      <StatusBar style="light" backgroundColor={COLORS.bgCanvas} />
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        {/* Main View */}
        <View style={styles.body}>
          {ledgerCustomerId ? (
            <CustomerLedgerScreen
              state={db}
              customerId={ledgerCustomerId}
              onBack={() => setLedgerCustomerId(null)}
              onTapInstallment={(ctx) => setPaymentContext(ctx)}
            />
          ) : navTab === 'HOME' ? (
            <DashboardScreen
              state={db}
              onAddCustomer={() => setAddCustomerOpen(true)}
              onNavigateCollect={(sec) => {
                setCollectMode(sec);
                setNavTab('COLLECT');
              }}
              onNavigateReports={() => setNavTab('REPORTS')}
              onOpenLedger={(id) => setLedgerCustomerId(id)}
              onRecordPayment={(ctx) => setPaymentContext(ctx)}
            />
          ) : navTab === 'COLLECT' ? (
            <CollectionsScreen
              state={db}
              mode={collectMode}
              onChangeMode={setCollectMode}
              onOpenCustomers={() => setNavTab('CUSTOMERS')}
              onOpenLedger={(id) => setLedgerCustomerId(id)}
              onRecordPayment={(ctx) => setPaymentContext(ctx)}
              onBatchCollect={(items) => {
                let next = db;
                const today = getTodayISO();
                for (const item of items) {
                  next = recordPayment(next, {
                    loanId: item.loan.id,
                    customerId: item.customer.id,
                    installmentId: item.computed.installment.id,
                    installmentSerialNo: item.computed.installment.serialNo,
                    amount: item.computed.pendingAmount,
                    paymentDate: today,
                    remark: 'Batch collected',
                  });
                }
                commitState(next);
                showToast(`Collected ${items.length} payment(s)`);
              }}
              onAddRoute={(name) => {
                commitState(addRouteArea(db, name));
                showToast(`Added area "${name}"`);
              }}
              onUpdateRoute={(id, name) => {
                commitState(updateRouteArea(db, id, name));
                showToast('Area updated');
              }}
              onDeleteRoute={(id) => {
                commitState(deleteRouteArea(db, id));
                showToast('Area deleted');
              }}
            />
          ) : navTab === 'CUSTOMERS' ? (
            <CustomersScreen
              state={db}
              onAddCustomer={() => setAddCustomerOpen(true)}
              onOpenLedger={(id) => setLedgerCustomerId(id)}
              onUpdateProfile={(id, updates) => {
                commitState(updateCustomerProfile(db, id, updates));
                showToast('Customer updated');
              }}
              onToggleInactive={(id) => {
                commitState(toggleCustomerInactive(db, id));
                showToast('Account status updated');
              }}
              onDeleteCustomer={(id) => {
                const target = db.customers.find((c) => c.id === id);
                commitState(deleteCustomerPermanent(db, id));
                showToast(
                  target ? `Deleted #${target.customerNoFormatted} ${target.name}` : 'Customer deleted'
                );
              }}
              onSetupPin={() => setSettingUpPin(true)}
            />
          ) : navTab === 'REPORTS' ? (
            <ReportsScreen state={db} onOpenLedger={(id) => setLedgerCustomerId(id)} />
          ) : (
            <SettingsScreen
              state={db}
              onUpdateBusiness={(businessName, ownerMobile) => {
                commitState({
                  ...db,
                  settings: { ...db.settings, businessName, ownerMobile },
                });
                showToast('Business profile updated');
              }}
              onOpenRoutes={() => {
                setCollectMode('ROUTES');
                setNavTab('COLLECT');
              }}
              onTogglePinLock={(enabled) => {
                commitState({
                  ...db,
                  settings: { ...db.settings, pinEnabled: enabled },
                });
                showToast(enabled ? 'PIN lock enabled' : 'PIN lock disabled');
              }}
              onSetupPin={() => setSettingUpPin(true)}
              onLockNow={() => setUnlocked(false)}
            />
          )}
        </View>

        {/* Bottom Navigation Bar (5 tabs) */}
        <SafeAreaView edges={['bottom']} style={styles.navContainer}>
          <View style={styles.navBar}>
            {tabs.map((tab) => {
              const active = !ledgerCustomerId && navTab === tab.id;
              return (
                <Pressable
                  key={tab.id}
                  style={styles.navItem}
                  onPress={() => {
                    setLedgerCustomerId(null);
                    setNavTab(tab.id);
                    if (tab.id === 'COLLECT') setCollectMode('HUB');
                  }}
                >
                  <Ionicons
                    name={tab.icon}
                    size={22}
                    color={active ? COLORS.goldLight : COLORS.subtle}
                  />
                  <Text style={[styles.navLabel, active && styles.navLabelActive]}>
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </SafeAreaView>

        {/* Toast */}
        {toast && (
          <View style={styles.toast}>
            <Text style={styles.toastText}>{toast}</Text>
          </View>
        )}

        {/* Modals */}
        <AddCustomerFlowModal
          visible={addCustomerOpen}
          nextCustomerNo={db.nextCustomerNo}
          routes={db.routes}
          onClose={() => setAddCustomerOpen(false)}
          onSave={(payload) => {
            commitState(addCustomerWithLoan(db, payload));
            showToast(`Added ${payload.name} (#${String(db.nextCustomerNo).padStart(3, '0')})`);
          }}
        />

        <PaymentSheetModal
          context={paymentContext}
          onClose={() => setPaymentContext(null)}
          onRecordPayment={(payload) => {
            commitState(recordPayment(db, payload));
            showToast(`Saved ₹${payload.amount} payment`);
          }}
          onVoidPayment={(paymentId, reason) => {
            commitState(voidPayment(db, paymentId, reason));
            showToast('Payment voided & logged in Audit');
          }}
          onRestorePayment={(paymentId) => {
            commitState(restoreVoidedPayment(db, paymentId));
            showToast('Voided payment restored');
          }}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: COLORS.bgCanvas,
  },
  body: {
    flex: 1,
  },
  navContainer: {
    backgroundColor: COLORS.bgSurface,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderGold,
  },
  navBar: {
    flexDirection: 'row',
    height: 62,
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  navItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  navLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.subtle,
  },
  navLabelActive: {
    color: COLORS.goldLight,
  },
  toast: {
    position: 'absolute',
    bottom: 84,
    alignSelf: 'center',
    backgroundColor: '#1F1E18',
    borderWidth: 1,
    borderColor: COLORS.gold,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  toastText: {
    color: COLORS.goldLight,
    fontSize: 13,
    fontWeight: '700',
  },
});
