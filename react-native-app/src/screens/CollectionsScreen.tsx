import React, { useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  addDaysISO,
  computeLoanSummary,
  formatDisplayDate,
  formatRupees,
  formatShortDate,
  getISOWeekday,
  getTodayISO,
  getWeekDates,
  getWeekStartMonday,
  MONTH_LABELS,
  WEEKDAY_LABELS,
} from '../engine/calculations';
import { COLORS, getAvatarColor, getInitials } from '../theme';
import type {
  ComputedInstallment,
  Customer,
  LedgerDatabaseState,
  Loan,
  Weekday,
} from '../types/ledger';

export type CollectionMode = 'HUB' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'ROUTES';

interface CollectionsScreenProps {
  state: LedgerDatabaseState;
  mode: CollectionMode;
  onChangeMode: (mode: CollectionMode) => void;
  onOpenCustomers: () => void;
  onOpenLedger: (customerId: string) => void;
  onRecordPayment: (payload: {
    customer: Customer;
    loan: Loan;
    computed: ComputedInstallment;
  }) => void;
  onBatchCollect: (
    items: Array<{ customer: Customer; loan: Loan; computed: ComputedInstallment }>
  ) => void;
  onAddRoute: (name: string) => void;
  onUpdateRoute: (routeId: string, name: string) => void;
  onDeleteRoute: (routeId: string) => void;
}

export const CollectionsScreen: React.FC<CollectionsScreenProps> = ({
  state,
  mode,
  onChangeMode,
  onOpenCustomers,
  onOpenLedger,
  onRecordPayment,
  onBatchCollect,
  onAddRoute,
  onUpdateRoute,
  onDeleteRoute,
}) => {
  const todayISO = getTodayISO();
  const [dailyDate, setDailyDate] = useState(todayISO);

  const [weekMonday, setWeekMonday] = useState(getWeekStartMonday(todayISO));
  const [selectedWeekday, setSelectedWeekday] = useState<Weekday>(getISOWeekday(todayISO));
  const [selectedRouteId, setSelectedRouteId] = useState<string>('ALL');
  const [selectedBatchIds, setSelectedBatchIds] = useState<Record<string, boolean>>({});

  const nowDate = new Date();
  const [selectedMonth, setSelectedMonth] = useState<number>(nowDate.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState<number>(nowDate.getFullYear());
  const [monthSearch, setMonthSearch] = useState('');

  const [newRouteName, setNewRouteName] = useState('');
  const [editingRouteId, setEditingRouteId] = useState<string | null>(null);
  const [editingRouteText, setEditingRouteText] = useState('');

  const customerMap = useMemo(() => {
    const map = new Map<string, Customer>();
    for (const c of state.customers) map.set(c.id, c);
    return map;
  }, [state.customers]);

  const routeMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of state.routes) map.set(r.id, r.name);
    return map;
  }, [state.routes]);

  const loanSummaries = useMemo(() => {
    return state.loans.map((loan) => {
      const customer = customerMap.get(loan.customerId);
      const insts = state.installments.filter((i) => i.loanId === loan.id);
      const pays = state.payments.filter((p) => p.loanId === loan.id);
      return {
        customer,
        loan,
        summary: computeLoanSummary(loan, insts, pays, customer, todayISO),
      };
    });
  }, [state, customerMap, todayISO]);

  const counts = useMemo(() => {
    let daily = 0;
    let weekly = 0;
    let monthly = 0;
    for (const l of state.loans) {
      if (l.collectionType === 'DAILY') daily++;
      else if (l.collectionType === 'WEEKLY') weekly++;
      else monthly++;
    }
    return { daily, weekly, monthly };
  }, [state.loans]);

  // Daily rows
  const dailyRows = useMemo(() => {
    const rows: Array<{ customer: Customer; loan: Loan; computed: ComputedInstallment }> = [];
    for (const item of loanSummaries) {
      if (!item.customer || item.customer.isInactive) continue;
      if (item.loan.collectionType !== 'DAILY') continue;
      const match = item.summary.computedInstallments.find(
        (ci) => ci.installment.dueDate === dailyDate
      );
      if (match) rows.push({ customer: item.customer, loan: item.loan, computed: match });
    }
    return rows.sort((a, b) => a.customer.customerNo - b.customer.customerNo);
  }, [loanSummaries, dailyDate]);

  // Weekly rows matching Screen 10
  const weekDays = useMemo(() => getWeekDates(weekMonday), [weekMonday]);
  const selectedWeekDateISO =
    weekDays.find((d) => d.weekday === selectedWeekday)?.dateISO ?? weekMonday;

  const weeklyRows = useMemo(() => {
    const rows: Array<{ customer: Customer; loan: Loan; computed: ComputedInstallment }> = [];
    for (const item of loanSummaries) {
      if (!item.customer || item.customer.isInactive) continue;
      if (item.loan.collectionType !== 'WEEKLY') continue;
      if (item.loan.weeklyWeekday !== selectedWeekday) continue;
      if (selectedRouteId !== 'ALL' && item.loan.routeId !== selectedRouteId) continue;

      const match = item.summary.computedInstallments.find(
        (ci) => ci.installment.dueDate === selectedWeekDateISO
      );
      if (match) rows.push({ customer: item.customer, loan: item.loan, computed: match });
    }
    return rows.sort((a, b) => a.customer.customerNo - b.customer.customerNo);
  }, [loanSummaries, selectedWeekday, selectedRouteId, selectedWeekDateISO]);

  const batchSelection = useMemo(() => {
    const picked = weeklyRows.filter(
      (r) => selectedBatchIds[r.computed.installment.id] && r.computed.pendingAmount > 0
    );
    const total = picked.reduce((sum, r) => sum + r.computed.pendingAmount, 0);
    return { picked, total };
  }, [weeklyRows, selectedBatchIds]);

  // Monthly rows
  const monthPrefix = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
  const monthlyRows = useMemo(() => {
    const q = monthSearch.trim().toLowerCase();
    const rows: Array<{ customer: Customer; loan: Loan; computed: ComputedInstallment }> = [];
    for (const item of loanSummaries) {
      if (!item.customer || item.customer.isInactive) continue;
      if (item.loan.collectionType !== 'MONTHLY') continue;
      if (
        q &&
        !item.customer.name.toLowerCase().includes(q) &&
        !item.customer.customerNoFormatted.includes(q) &&
        !item.customer.mobile.includes(q)
      ) {
        continue;
      }
      const match = item.summary.computedInstallments.find((ci) =>
        ci.installment.dueDate.startsWith(monthPrefix)
      );
      if (match) rows.push({ customer: item.customer, loan: item.loan, computed: match });
    }
    return rows.sort((a, b) => a.customer.customerNo - b.customer.customerNo);
  }, [loanSummaries, monthPrefix, monthSearch]);

  const toggleBatchItem = (installmentId: string) => {
    setSelectedBatchIds((prev) => ({ ...prev, [installmentId]: !prev[installmentId] }));
  };

  const handleConfirmBatch = () => {
    if (batchSelection.picked.length === 0) return;
    Alert.alert(
      'Mark as Collected',
      `Record full payment for ${batchSelection.picked.length} customer(s) totaling ${formatRupees(batchSelection.total)}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm',
          onPress: () => {
            onBatchCollect(batchSelection.picked);
            setSelectedBatchIds({});
          },
        },
      ]
    );
  };

  const renderStatusPill = (status: ComputedInstallment['status']) => {
    const color =
      status === 'PAID'
        ? COLORS.paid
        : status === 'PARTIAL'
        ? COLORS.partial
        : status === 'MISSED'
        ? COLORS.missed
        : COLORS.pending;
    const bg =
      status === 'PAID'
        ? COLORS.paidBg
        : status === 'PARTIAL'
        ? COLORS.partialBg
        : status === 'MISSED'
        ? COLORS.missedBg
        : COLORS.pendingBg;
    return (
      <View style={[styles.statusBadge, { backgroundColor: bg }]}>
        <Text style={[styles.statusBadgeText, { color }]}>{status}</Text>
      </View>
    );
  };

  // SCREEN 9: Collections Hub
  if (mode === 'HUB') {
    const categories = [
      {
        title: 'Daily Collection',
        sub: `${counts.daily} Customers`,
        icon: 'today' as const,
        onPress: () => onChangeMode('DAILY'),
      },
      {
        title: 'Weekly Collection',
        sub: `${counts.weekly} Customers`,
        icon: 'calendar' as const,
        onPress: () => onChangeMode('WEEKLY'),
      },
      {
        title: 'Monthly Collection',
        sub: `${counts.monthly} Customers`,
        icon: 'calendar-number' as const,
        onPress: () => onChangeMode('MONTHLY'),
      },
      {
        title: 'Area / Route Wise',
        sub: `${state.routes.length} Areas · Manage collection by place`,
        icon: 'location' as const,
        onPress: () => onChangeMode('ROUTES'),
      },
      {
        title: 'All Customers',
        sub: `${state.customers.length} Total · View and search all records`,
        icon: 'people' as const,
        onPress: onOpenCustomers,
      },
    ];

    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <Text style={styles.screenTitle}>Collections</Text>
        <Text style={styles.screenSub}>வசூல் பிரிவுகள் — Choose a collection section</Text>

        <View style={styles.hubList}>
          {categories.map((cat) => (
            <Pressable key={cat.title} style={styles.hubRow} onPress={cat.onPress}>
              <View style={styles.hubIconBox}>
                <Ionicons name={cat.icon} size={24} color={COLORS.goldLight} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.hubTitle}>{cat.title}</Text>
                <Text style={styles.hubSub}>{cat.sub}</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={COLORS.subtle} />
            </Pressable>
          ))}
        </View>
      </ScrollView>
    );
  }

  // SCREEN 11: Manage Areas / Routes
  if (mode === 'ROUTES') {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <View style={styles.subHeader}>
          <Pressable style={styles.backIcon} onPress={() => onChangeMode('HUB')}>
            <Ionicons name="arrow-back" size={20} color={COLORS.goldLight} />
          </Pressable>
          <Text style={styles.subHeaderTitle}>Manage Areas / Routes</Text>
        </View>

        <View style={styles.addRouteCard}>
          <TextInput
            style={styles.routeInput}
            placeholder="New area / route name (e.g., Kattur)"
            placeholderTextColor={COLORS.subtle}
            value={newRouteName}
            onChangeText={setNewRouteName}
          />
          <Pressable
            style={styles.addRouteBtn}
            onPress={() => {
              if (!newRouteName.trim()) return;
              onAddRoute(newRouteName.trim());
              setNewRouteName('');
            }}
          >
            <Ionicons name="add" size={20} color="#11100C" />
            <Text style={styles.addRouteBtnText}>Add Area</Text>
          </Pressable>
        </View>

        <View style={{ gap: 10, marginTop: 14 }}>
          {state.routes.map((route) => {
            const customerCount = state.loans.filter((l) => l.routeId === route.id).length;
            const isEditing = editingRouteId === route.id;
            return (
              <View key={route.id} style={styles.routeRow}>
                <View style={styles.hubIconBox}>
                  <Ionicons name="location" size={20} color={COLORS.goldLight} />
                </View>
                <View style={{ flex: 1 }}>
                  {isEditing ? (
                    <TextInput
                      style={styles.editRouteInput}
                      value={editingRouteText}
                      onChangeText={setEditingRouteText}
                      autoFocus
                    />
                  ) : (
                    <>
                      <Text style={styles.hubTitle}>{route.name}</Text>
                      <Text style={styles.hubSub}>{customerCount} Weekly Customers</Text>
                    </>
                  )}
                </View>
                {isEditing ? (
                  <Pressable
                    style={styles.smallGoldBtn}
                    onPress={() => {
                      if (editingRouteText.trim()) {
                        onUpdateRoute(route.id, editingRouteText.trim());
                      }
                      setEditingRouteId(null);
                    }}
                  >
                    <Text style={styles.smallGoldBtnText}>Save</Text>
                  </Pressable>
                ) : (
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Pressable
                      style={styles.iconAction}
                      onPress={() => {
                        setEditingRouteId(route.id);
                        setEditingRouteText(route.name);
                      }}
                    >
                      <Ionicons name="pencil" size={16} color={COLORS.goldLight} />
                    </Pressable>
                    <Pressable
                      style={styles.iconAction}
                      onPress={() =>
                        Alert.alert(
                          'Delete Area',
                          `Remove "${route.name}"? Customers will stay safe without a route.`,
                          [
                            { text: 'Cancel', style: 'cancel' },
                            {
                              text: 'Delete',
                              style: 'destructive',
                              onPress: () => onDeleteRoute(route.id),
                            },
                          ]
                        )
                      }
                    >
                      <Ionicons name="trash-outline" size={16} color={COLORS.missed} />
                    </Pressable>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      </ScrollView>
    );
  }

  // SCREEN 10: Weekly Collection — Day & Route Wise
  if (mode === 'WEEKLY') {
    return (
      <View style={styles.screen}>
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 110 }]}>
          <View style={styles.subHeader}>
            <Pressable style={styles.backIcon} onPress={() => onChangeMode('HUB')}>
              <Ionicons name="arrow-back" size={20} color={COLORS.goldLight} />
            </Pressable>
            <Text style={styles.subHeaderTitle}>Weekly Collection</Text>
            <Pressable style={styles.manageLink} onPress={() => onChangeMode('ROUTES')}>
              <Ionicons name="location-outline" size={16} color={COLORS.goldLight} />
              <Text style={styles.manageLinkText}>Routes</Text>
            </Pressable>
          </View>

          {/* Week selector */}
          <View style={styles.dateNavRow}>
            <Pressable
              style={styles.navArrow}
              onPress={() => setWeekMonday((m) => addDaysISO(m, -7))}
            >
              <Ionicons name="chevron-back" size={20} color={COLORS.goldLight} />
            </Pressable>
            <Text style={styles.dateNavText}>
              {formatShortDate(weekMonday)} – {formatShortDate(addDaysISO(weekMonday, 6))}
            </Text>
            <Pressable
              style={styles.navArrow}
              onPress={() => setWeekMonday((m) => addDaysISO(m, 7))}
            >
              <Ionicons name="chevron-forward" size={20} color={COLORS.goldLight} />
            </Pressable>
          </View>

          {/* 7 Weekday Tabs (Mon-Sun) matching Screen 10 */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {weekDays.map((d) => {
                const active = d.weekday === selectedWeekday;
                return (
                  <Pressable
                    key={d.weekday}
                    style={[styles.weekdayTab, active && styles.weekdayTabActive]}
                    onPress={() => {
                      setSelectedWeekday(d.weekday);
                      setSelectedBatchIds({});
                    }}
                  >
                    <Text style={[styles.weekdayTabDay, active && styles.weekdayTabTextActive]}>
                      {WEEKDAY_LABELS[d.weekday].short}
                    </Text>
                    <Text style={[styles.weekdayTabDate, active && styles.weekdayTabTextActive]}>
                      {formatShortDate(d.dateISO)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>

          {/* Route / Place filter pills */}
          <Text style={styles.filterLabel}>Route / Place</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable
                style={[styles.routePill, selectedRouteId === 'ALL' && styles.routePillActive]}
                onPress={() => setSelectedRouteId('ALL')}
              >
                <Text
                  style={[
                    styles.routePillText,
                    selectedRouteId === 'ALL' && styles.routePillTextActive,
                  ]}
                >
                  All Routes
                </Text>
              </Pressable>
              {state.routes.map((r) => {
                const active = selectedRouteId === r.id;
                return (
                  <Pressable
                    key={r.id}
                    style={[styles.routePill, active && styles.routePillActive]}
                    onPress={() => setSelectedRouteId(r.id)}
                  >
                    <Text style={[styles.routePillText, active && styles.routePillTextActive]}>
                      {r.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>

          {/* Weekly customer list */}
          <View style={{ gap: 10, marginTop: 14 }}>
            {weeklyRows.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>
                  No weekly customers due on {WEEKDAY_LABELS[selectedWeekday].full} ({formatDisplayDate(selectedWeekDateISO)}).
                </Text>
              </View>
            ) : (
              weeklyRows.map(({ customer, loan, computed }) => {
                const checked = !!selectedBatchIds[computed.installment.id];
                const isPaid = computed.status === 'PAID';
                return (
                  <Pressable
                    key={computed.installment.id}
                    style={styles.collectRow}
                    onPress={() => onRecordPayment({ customer, loan, computed })}
                  >
                    <View style={[styles.avatar, { backgroundColor: getAvatarColor(customer.id) }]}>
                      <Text style={styles.avatarText}>{getInitials(customer.name)}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowName}>
                        #{customer.customerNoFormatted} {customer.name}
                      </Text>
                      <Text style={styles.rowSub}>
                        {formatRupees(computed.installment.expectedAmount)} (Week) •{' '}
                        {loan.routeId ? routeMap.get(loan.routeId) ?? customer.place : customer.place}
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
                        {renderStatusPill(computed.status)}
                        {computed.receivedAmount > 0 && (
                          <Text style={styles.rowReceived}>
                            Rcvd: {formatRupees(computed.receivedAmount)}
                          </Text>
                        )}
                      </View>
                    </View>

                    {!isPaid ? (
                      <Pressable
                        style={[styles.checkbox, checked && styles.checkboxChecked]}
                        onPress={() => toggleBatchItem(computed.installment.id)}
                        hitSlop={8}
                      >
                        {checked && <Ionicons name="checkmark" size={18} color="#11100C" />}
                      </Pressable>
                    ) : (
                      <Pressable
                        style={styles.iconAction}
                        onPress={() => onOpenLedger(customer.id)}
                      >
                        <Ionicons name="book-outline" size={18} color={COLORS.goldLight} />
                      </Pressable>
                    )}
                  </Pressable>
                );
              })
            )}
          </View>
        </ScrollView>

        {/* Bottom batch action bar matching Screen 10 */}
        {batchSelection.picked.length > 0 && (
          <View style={styles.batchBar}>
            <View style={styles.batchSummaryRow}>
              <Text style={styles.batchText}>Selected : {batchSelection.picked.length}</Text>
              <Text style={styles.batchTotal}>Total : {formatRupees(batchSelection.total)}</Text>
            </View>
            <Pressable style={styles.batchGoldBtn} onPress={handleConfirmBatch}>
              <Text style={styles.batchGoldBtnText}>Mark as Collected</Text>
            </Pressable>
          </View>
        )}
      </View>
    );
  }

  // DAILY & MONTHLY sections
  const activeRows = mode === 'DAILY' ? dailyRows : monthlyRows;
  const totalExpected = activeRows.reduce((s, r) => s + r.computed.installment.expectedAmount, 0);
  const totalReceived = activeRows.reduce((s, r) => s + r.computed.receivedAmount, 0);
  const totalPending = activeRows.reduce((s, r) => s + r.computed.pendingAmount, 0);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.subHeader}>
        <Pressable style={styles.backIcon} onPress={() => onChangeMode('HUB')}>
          <Ionicons name="arrow-back" size={20} color={COLORS.goldLight} />
        </Pressable>
        <Text style={styles.subHeaderTitle}>
          {mode === 'DAILY' ? 'Daily Collection' : 'Monthly Collection'}
        </Text>
      </View>

      {mode === 'DAILY' ? (
        <View style={styles.dateNavRow}>
          <Pressable
            style={styles.navArrow}
            onPress={() => setDailyDate((d) => addDaysISO(d, -1))}
          >
            <Ionicons name="chevron-back" size={20} color={COLORS.goldLight} />
          </Pressable>
          <Pressable onPress={() => setDailyDate(todayISO)}>
            <Text style={styles.dateNavText}>{formatDisplayDate(dailyDate)}</Text>
          </Pressable>
          <Pressable
            style={styles.navArrow}
            onPress={() => setDailyDate((d) => addDaysISO(d, 1))}
          >
            <Ionicons name="chevron-forward" size={20} color={COLORS.goldLight} />
          </Pressable>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          <View style={styles.dateNavRow}>
            <Pressable style={styles.navArrow} onPress={() => setSelectedYear((y) => y - 1)}>
              <Ionicons name="chevron-back" size={20} color={COLORS.goldLight} />
            </Pressable>
            <Text style={styles.dateNavText}>{selectedYear}</Text>
            <Pressable style={styles.navArrow} onPress={() => setSelectedYear((y) => y + 1)}>
              <Ionicons name="chevron-forward" size={20} color={COLORS.goldLight} />
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {MONTH_LABELS.map((label, idx) => {
                const m = idx + 1;
                const active = selectedMonth === m;
                return (
                  <Pressable
                    key={label}
                    style={[styles.routePill, active && styles.routePillActive]}
                    onPress={() => setSelectedMonth(m)}
                  >
                    <Text style={[styles.routePillText, active && styles.routePillTextActive]}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
          <TextInput
            style={styles.searchBox}
            placeholder="Search customer by name, number, or mobile..."
            placeholderTextColor={COLORS.subtle}
            value={monthSearch}
            onChangeText={setMonthSearch}
          />
        </View>
      )}

      {/* Summary Strip */}
      <View style={styles.summaryStrip}>
        <View style={styles.stripCell}>
          <Text style={styles.stripLabel}>Expected</Text>
          <Text style={styles.stripValue}>{formatRupees(totalExpected)}</Text>
        </View>
        <View style={styles.stripCell}>
          <Text style={styles.stripLabel}>Received</Text>
          <Text style={[styles.stripValue, { color: COLORS.paid }]}>
            {formatRupees(totalReceived)}
          </Text>
        </View>
        <View style={styles.stripCell}>
          <Text style={styles.stripLabel}>Pending</Text>
          <Text style={[styles.stripValue, { color: COLORS.missed }]}>
            {formatRupees(totalPending)}
          </Text>
        </View>
      </View>

      {/* Rows */}
      <View style={{ gap: 10, marginTop: 14 }}>
        {activeRows.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>No customers due for this period.</Text>
          </View>
        ) : (
          activeRows.map(({ customer, loan, computed }) => (
            <Pressable
              key={computed.installment.id}
              style={styles.collectRow}
              onPress={() => onRecordPayment({ customer, loan, computed })}
            >
              <View style={[styles.avatar, { backgroundColor: getAvatarColor(customer.id) }]}>
                <Text style={styles.avatarText}>{getInitials(customer.name)}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowName}>
                  #{customer.customerNoFormatted} {customer.name}
                </Text>
                <Text style={styles.rowSub}>
                  {customer.place || 'No place'} • Entry #{computed.installment.serialNo}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
                  {renderStatusPill(computed.status)}
                  <Text style={styles.rowReceived}>
                    Exp: {formatRupees(computed.installment.expectedAmount)} | Rcvd:{' '}
                    {formatRupees(computed.receivedAmount)}
                  </Text>
                </View>
              </View>
              <Pressable style={styles.iconAction} onPress={() => onOpenLedger(customer.id)}>
                <Ionicons name="book-outline" size={18} color={COLORS.goldLight} />
              </Pressable>
            </Pressable>
          ))
        )}
      </View>
    </ScrollView>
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
  screenTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: COLORS.goldLight,
  },
  screenSub: {
    marginTop: 2,
    fontSize: 13,
    color: COLORS.muted,
    marginBottom: 16,
  },
  hubList: {
    gap: 12,
  },
  hubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: COLORS.bgSurface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    padding: 16,
  },
  hubIconBox: {
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hubTitle: {
    color: COLORS.cream,
    fontSize: 16,
    fontWeight: '800',
  },
  hubSub: {
    marginTop: 2,
    color: COLORS.subtle,
    fontSize: 12,
  },
  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  backIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.bgSurface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subHeaderTitle: {
    flex: 1,
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.goldLight,
  },
  manageLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    backgroundColor: COLORS.bgSurface,
  },
  manageLinkText: {
    color: COLORS.goldLight,
    fontSize: 12,
    fontWeight: '700',
  },
  dateNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.bgSurface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    padding: 8,
  },
  navArrow: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateNavText: {
    color: COLORS.cream,
    fontSize: 15,
    fontWeight: '800',
  },
  weekdayTab: {
    minWidth: 64,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: COLORS.bgSurface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    alignItems: 'center',
  },
  weekdayTabActive: {
    backgroundColor: COLORS.gold,
    borderColor: COLORS.gold,
  },
  weekdayTabDay: {
    color: COLORS.cream,
    fontSize: 13,
    fontWeight: '800',
  },
  weekdayTabDate: {
    marginTop: 2,
    color: COLORS.subtle,
    fontSize: 11,
    fontWeight: '600',
  },
  weekdayTabTextActive: {
    color: '#11100C',
  },
  filterLabel: {
    marginTop: 14,
    marginBottom: 8,
    color: COLORS.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  routePill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: COLORS.bgSurface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
  },
  routePillActive: {
    backgroundColor: COLORS.gold,
    borderColor: COLORS.gold,
  },
  routePillText: {
    color: COLORS.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  routePillTextActive: {
    color: '#11100C',
  },
  summaryStrip: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
  },
  stripCell: {
    flex: 1,
    backgroundColor: COLORS.bgSurface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    padding: 10,
    alignItems: 'center',
  },
  stripLabel: {
    color: COLORS.subtle,
    fontSize: 11,
    fontWeight: '700',
  },
  stripValue: {
    marginTop: 3,
    color: COLORS.cream,
    fontSize: 14,
    fontWeight: '800',
  },
  collectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.bgSurface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    padding: 12,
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
  rowName: {
    color: COLORS.cream,
    fontSize: 15,
    fontWeight: '800',
  },
  rowSub: {
    marginTop: 2,
    color: COLORS.subtle,
    fontSize: 12,
  },
  rowReceived: {
    color: COLORS.muted,
    fontSize: 11,
    fontWeight: '600',
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  checkbox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: COLORS.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: {
    backgroundColor: COLORS.gold,
  },
  batchBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: COLORS.bgSurface,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderGold,
    padding: 14,
    gap: 10,
  },
  batchSummaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  batchText: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: '700',
  },
  batchTotal: {
    color: COLORS.goldLight,
    fontSize: 15,
    fontWeight: '800',
  },
  batchGoldBtn: {
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: COLORS.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  batchGoldBtnText: {
    color: '#11100C',
    fontSize: 15,
    fontWeight: '800',
  },
  addRouteCard: {
    flexDirection: 'row',
    gap: 8,
  },
  routeInput: {
    flex: 1,
    backgroundColor: COLORS.bgInput,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 12,
    paddingHorizontal: 14,
    minHeight: 48,
    color: COLORS.cream,
    fontSize: 14,
  },
  addRouteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.gold,
    borderRadius: 12,
    paddingHorizontal: 14,
  },
  addRouteBtnText: {
    color: '#11100C',
    fontSize: 13,
    fontWeight: '800',
  },
  routeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.bgSurface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    padding: 12,
  },
  editRouteInput: {
    backgroundColor: COLORS.bgInput,
    borderWidth: 1,
    borderColor: COLORS.gold,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    color: COLORS.cream,
    fontSize: 14,
  },
  smallGoldBtn: {
    backgroundColor: COLORS.gold,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  smallGoldBtnText: {
    color: '#11100C',
    fontSize: 12,
    fontWeight: '800',
  },
  iconAction: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBox: {
    backgroundColor: COLORS.bgInput,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 12,
    paddingHorizontal: 14,
    minHeight: 46,
    color: COLORS.cream,
    fontSize: 14,
  },
  emptyBox: {
    backgroundColor: COLORS.bgSurface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    padding: 20,
    alignItems: 'center',
  },
  emptyText: {
    color: COLORS.subtle,
    fontSize: 13,
    textAlign: 'center',
  },
});
