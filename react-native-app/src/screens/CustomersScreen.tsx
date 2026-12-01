import React, { useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { verifyPin } from '../db/storage';
import { computeLoanSummary, formatRupees, getTodayISO } from '../engine/calculations';
import { COLORS, getAvatarColor, getInitials } from '../theme';
import type {
  AccountStatus,
  CollectionType,
  Customer,
  LedgerDatabaseState,
} from '../types/ledger';

interface CustomersScreenProps {
  state: LedgerDatabaseState;
  onAddCustomer: () => void;
  onOpenLedger: (customerId: string) => void;
  onUpdateProfile: (
    customerId: string,
    updates: { name: string; mobile: string; place: string; notes: string }
  ) => void;
  onToggleInactive: (customerId: string) => void;
  onDeleteCustomer: (customerId: string) => void;
  onSetupPin: () => void;
}

export const CustomersScreen: React.FC<CustomersScreenProps> = ({
  state,
  onAddCustomer,
  onOpenLedger,
  onUpdateProfile,
  onToggleInactive,
  onDeleteCustomer,
  onSetupPin,
}) => {
  const todayISO = getTodayISO();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | CollectionType>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AccountStatus>('ALL');

  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [editName, setEditName] = useState('');
  const [editMobile, setEditMobile] = useState('');
  const [editPlace, setEditPlace] = useState('');
  const [editNotes, setEditNotes] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [deletePin, setDeletePin] = useState('');
  const [deletePinError, setDeletePinError] = useState<string | null>(null);

  const hasPrivatePin = Boolean(state.settings.pinHash && state.settings.pinSalt);

  const handleVerifyAndDelete = async () => {
    if (!deleteTarget) return;
    if (!state.settings.pinHash || !state.settings.pinSalt) {
      setDeletePinError('Set your private 4-digit PIN first.');
      return;
    }
    if (!/^\d{4}$/.test(deletePin)) {
      setDeletePinError('Enter your 4-digit private PIN.');
      return;
    }
    const ok = await verifyPin(deletePin, state.settings.pinHash, state.settings.pinSalt);
    if (!ok) {
      setDeletePinError('Incorrect Private PIN.');
      setDeletePin('');
      return;
    }
    onDeleteCustomer(deleteTarget.id);
    setDeleteTarget(null);
    setDeletePin('');
    setDeletePinError(null);
  };

  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.customers
      .map((customer) => {
        const loan = state.loans.find((l) => l.customerId === customer.id);
        if (!loan) return null;
        const insts = state.installments.filter((i) => i.loanId === loan.id);
        const pays = state.payments.filter((p) => p.loanId === loan.id);
        const summary = computeLoanSummary(loan, insts, pays, customer, todayISO);
        return { customer, loan, summary };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null)
      .filter((row) => {
        if (typeFilter !== 'ALL' && row.loan.collectionType !== typeFilter) return false;
        if (statusFilter !== 'ALL' && row.summary.accountStatus !== statusFilter) return false;
        if (q) {
          const hit =
            row.customer.customerNoFormatted.includes(q) ||
            row.customer.name.toLowerCase().includes(q) ||
            row.customer.mobile.includes(q) ||
            row.customer.place.toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => a.customer.customerNo - b.customer.customerNo);
  }, [state, search, typeFilter, statusFilter, todayISO]);

  const openEdit = (c: Customer) => {
    setEditingCustomer(c);
    setEditName(c.name);
    setEditMobile(c.mobile);
    setEditPlace(c.place);
    setEditNotes(c.notes);
  };

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.title}>Customers</Text>
            <Text style={styles.subtitle}>{state.customers.length} registered accounts</Text>
          </View>
          <Pressable style={styles.addBtn} onPress={onAddCustomer}>
            <Ionicons name="add" size={18} color="#11100C" />
            <Text style={styles.addBtnText}>Add New</Text>
          </Pressable>
        </View>

        <View style={styles.searchRow}>
          <Ionicons name="search" size={18} color={COLORS.subtle} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by A/C No (001), name, or mobile..."
            placeholderTextColor={COLORS.subtle}
            value={search}
            onChangeText={setSearch}
          />
        </View>

        {/* Type filter */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
          <View style={styles.chipRow}>
            {(['ALL', 'DAILY', 'WEEKLY', 'MONTHLY'] as const).map((t) => {
              const active = typeFilter === t;
              return (
                <Pressable
                  key={t}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setTypeFilter(t)}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{t}</Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>

        {/* Status filter */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
          <View style={styles.chipRow}>
            {(['ALL', 'ACTIVE', 'OVERDUE', 'COMPLETED', 'INACTIVE'] as const).map((s) => {
              const active = statusFilter === s;
              return (
                <Pressable
                  key={s}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setStatusFilter(s)}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{s}</Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>

        <View style={{ gap: 10, marginTop: 14 }}>
          {items.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>No customers match your filter.</Text>
            </View>
          ) : (
            items.map(({ customer, loan, summary }) => {
              const statusColor =
                summary.accountStatus === 'COMPLETED'
                  ? COLORS.paid
                  : summary.accountStatus === 'OVERDUE'
                  ? COLORS.missed
                  : summary.accountStatus === 'INACTIVE'
                  ? COLORS.subtle
                  : COLORS.goldLight;
              return (
                <Pressable
                  key={customer.id}
                  style={styles.card}
                  onPress={() => onOpenLedger(customer.id)}
                >
                  <View style={styles.cardTop}>
                    <View style={[styles.avatar, { backgroundColor: getAvatarColor(customer.id) }]}>
                      <Text style={styles.avatarText}>{getInitials(customer.name)}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardName}>
                        #{customer.customerNoFormatted} {customer.name}
                      </Text>
                      <Text style={styles.cardSub}>
                        {customer.mobile} • {customer.place || 'No place'}
                      </Text>
                    </View>
                    <Text style={[styles.statusTag, { color: statusColor }]}>
                      {summary.accountStatus}
                    </Text>
                  </View>

                  <View style={styles.metricsRow}>
                    <View style={styles.metricCell}>
                      <Text style={styles.metricLabel}>Type</Text>
                      <Text style={styles.metricVal}>{loan.collectionType}</Text>
                    </View>
                    <View style={styles.metricCell}>
                      <Text style={styles.metricLabel}>Collected</Text>
                      <Text style={[styles.metricVal, { color: COLORS.paid }]}>
                        {formatRupees(summary.totalCollected)}
                      </Text>
                    </View>
                    <View style={styles.metricCell}>
                      <Text style={styles.metricLabel}>Balance</Text>
                      <Text style={[styles.metricVal, { color: COLORS.missed }]}>
                        {formatRupees(summary.outstandingBalance)}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.cardActions}>
                    <Pressable
                      style={styles.ledgerBtn}
                      onPress={() => onOpenLedger(customer.id)}
                    >
                      <Ionicons name="book-outline" size={16} color="#11100C" />
                      <Text style={styles.ledgerBtnText}>Open Ledger (பேரேடு)</Text>
                    </Pressable>
                    <Pressable style={styles.smallIconBtn} onPress={() => openEdit(customer)}>
                      <Ionicons name="pencil" size={16} color={COLORS.goldLight} />
                    </Pressable>
                    <Pressable
                      style={styles.smallIconBtn}
                      onPress={() =>
                        Alert.alert(
                          customer.isInactive ? 'Reactivate Account' : 'Mark Inactive',
                          `Account #${customer.customerNoFormatted} keeps its number and all financial history permanently.`,
                          [
                            { text: 'Cancel', style: 'cancel' },
                            {
                              text: customer.isInactive ? 'Reactivate' : 'Mark Inactive',
                              onPress: () => onToggleInactive(customer.id),
                            },
                          ]
                        )
                      }
                    >
                      <Ionicons
                        name="power"
                        size={16}
                        color={customer.isInactive ? COLORS.paid : COLORS.partial}
                      />
                    </Pressable>
                    <Pressable
                      style={styles.smallIconBtn}
                      onPress={() => {
                        setDeleteTarget(customer);
                        setDeletePin('');
                        setDeletePinError(null);
                      }}
                    >
                      <Ionicons name="trash-outline" size={16} color={COLORS.missed} />
                    </Pressable>
                  </View>
                </Pressable>
              );
            })
          )}
        </View>
      </ScrollView>

      {/* Edit profile modal */}
      <Modal
        visible={!!editingCustomer}
        transparent
        animationType="fade"
        onRequestClose={() => setEditingCustomer(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              Edit #{editingCustomer?.customerNoFormatted}
            </Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Name"
              placeholderTextColor={COLORS.subtle}
              value={editName}
              onChangeText={setEditName}
            />
            <TextInput
              style={styles.modalInput}
              placeholder="Mobile"
              placeholderTextColor={COLORS.subtle}
              keyboardType="phone-pad"
              value={editMobile}
              onChangeText={setEditMobile}
            />
            <TextInput
              style={styles.modalInput}
              placeholder="Place"
              placeholderTextColor={COLORS.subtle}
              value={editPlace}
              onChangeText={setEditPlace}
            />
            <TextInput
              style={styles.modalInput}
              placeholder="Notes"
              placeholderTextColor={COLORS.subtle}
              value={editNotes}
              onChangeText={setEditNotes}
            />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
              <Pressable
                style={[styles.modalBtn, { backgroundColor: COLORS.bgElevated }]}
                onPress={() => setEditingCustomer(null)}
              >
                <Text style={{ color: COLORS.cream, fontWeight: '700' }}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.modalBtn, { backgroundColor: COLORS.gold }]}
                onPress={() => {
                  if (editingCustomer) {
                    onUpdateProfile(editingCustomer.id, {
                      name: editName,
                      mobile: editMobile,
                      place: editPlace,
                      notes: editNotes,
                    });
                  }
                  setEditingCustomer(null);
                }}
              >
                <Text style={{ color: '#11100C', fontWeight: '800' }}>Save</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Delete Customer with Private PIN Modal */}
      <Modal
        visible={!!deleteTarget}
        transparent
        animationType="fade"
        onRequestClose={() => setDeleteTarget(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { borderColor: COLORS.missed }]}>
            <Text style={[styles.modalTitle, { color: '#FCA5A5' }]}>
              Delete #{deleteTarget?.customerNoFormatted} {deleteTarget?.name}?
            </Text>
            <Text style={{ color: COLORS.muted, fontSize: 13 }}>
              Permanently deletes this customer and their loan/payment history. Enter the Private
              4-Digit PIN you set first to confirm.
            </Text>

            {!hasPrivatePin ? (
              <View style={{ gap: 10, marginTop: 6 }}>
                <Text style={{ color: COLORS.partial, fontSize: 12, fontWeight: '700' }}>
                  No Private PIN is set yet. Set your 4-digit PIN first to enable customer deletion.
                </Text>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Pressable
                    style={[styles.modalBtn, { backgroundColor: COLORS.bgElevated }]}
                    onPress={() => setDeleteTarget(null)}
                  >
                    <Text style={{ color: COLORS.cream, fontWeight: '700' }}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.modalBtn, { backgroundColor: COLORS.gold }]}
                    onPress={() => {
                      setDeleteTarget(null);
                      onSetupPin();
                    }}
                  >
                    <Text style={{ color: '#11100C', fontWeight: '800' }}>Set PIN First</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <>
                <TextInput
                  style={[styles.modalInput, { textAlign: 'center', fontSize: 20, letterSpacing: 10 }]}
                  placeholder="••••"
                  placeholderTextColor={COLORS.subtle}
                  keyboardType="number-pad"
                  secureTextEntry
                  maxLength={4}
                  value={deletePin}
                  onChangeText={(t) => {
                    setDeletePin(t.replace(/\D/g, '').slice(0, 4));
                    setDeletePinError(null);
                  }}
                />
                {deletePinError && (
                  <Text style={{ color: COLORS.missed, fontSize: 12, fontWeight: '700' }}>
                    {deletePinError}
                  </Text>
                )}
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
                  <Pressable
                    style={[styles.modalBtn, { backgroundColor: COLORS.bgElevated }]}
                    onPress={() => setDeleteTarget(null)}
                  >
                    <Text style={{ color: COLORS.cream, fontWeight: '700' }}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.modalBtn, { backgroundColor: COLORS.missed }]}
                    onPress={handleVerifyAndDelete}
                  >
                    <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>Confirm Delete</Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.bgCanvas,
  },
  content: {
    padding: 16,
    paddingBottom: 30,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: COLORS.goldLight,
  },
  subtitle: {
    fontSize: 13,
    color: COLORS.muted,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.gold,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  addBtnText: {
    color: '#11100C',
    fontSize: 13,
    fontWeight: '800',
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.bgInput,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 48,
  },
  searchInput: {
    flex: 1,
    color: COLORS.cream,
    fontSize: 14,
  },
  chipRow: {
    flexDirection: 'row',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: COLORS.bgSurface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
  },
  chipActive: {
    backgroundColor: COLORS.gold,
    borderColor: COLORS.gold,
  },
  chipText: {
    color: COLORS.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  chipTextActive: {
    color: '#11100C',
  },
  card: {
    backgroundColor: COLORS.bgSurface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    padding: 14,
    gap: 12,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  cardName: {
    color: COLORS.cream,
    fontSize: 16,
    fontWeight: '800',
  },
  cardSub: {
    color: COLORS.subtle,
    fontSize: 12,
    marginTop: 2,
  },
  statusTag: {
    fontSize: 11,
    fontWeight: '800',
  },
  metricsRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.bgElevated,
    borderRadius: 12,
    padding: 10,
  },
  metricCell: {
    flex: 1,
    alignItems: 'center',
  },
  metricLabel: {
    color: COLORS.subtle,
    fontSize: 11,
  },
  metricVal: {
    color: COLORS.cream,
    fontSize: 13,
    fontWeight: '800',
    marginTop: 2,
  },
  cardActions: {
    flexDirection: 'row',
    gap: 8,
  },
  ledgerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 40,
    borderRadius: 10,
    backgroundColor: COLORS.gold,
  },
  ledgerBtnText: {
    color: '#11100C',
    fontSize: 13,
    fontWeight: '800',
  },
  smallIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: {
    backgroundColor: COLORS.bgSurface,
    borderRadius: 14,
    padding: 20,
    alignItems: 'center',
  },
  emptyText: {
    color: COLORS.subtle,
    fontSize: 13,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: COLORS.bgSurface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    padding: 18,
    gap: 10,
  },
  modalTitle: {
    color: COLORS.goldLight,
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 4,
  },
  modalInput: {
    backgroundColor: COLORS.bgInput,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 46,
    color: COLORS.cream,
    fontSize: 14,
  },
  modalBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
