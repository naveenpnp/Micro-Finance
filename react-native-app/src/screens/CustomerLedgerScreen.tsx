import React, { useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import {
  buildNotebookLedgerRows,
  computeLoanSummary,
  formatDisplayDate,
  formatRupees,
  getTodayISO,
} from '../engine/calculations';
import { COLORS, getAvatarColor, getInitials } from '../theme';
import type {
  ComputedInstallment,
  Customer,
  LedgerDatabaseState,
  Loan,
} from '../types/ledger';

interface CustomerLedgerScreenProps {
  state: LedgerDatabaseState;
  customerId: string;
  onBack: () => void;
  onTapInstallment: (payload: {
    customer: Customer;
    loan: Loan;
    computed: ComputedInstallment;
  }) => void;
}

export const CustomerLedgerScreen: React.FC<CustomerLedgerScreenProps> = ({
  state,
  customerId,
  onBack,
  onTapInstallment,
}) => {
  const todayISO = getTodayISO();
  const [activeTab, setActiveTab] = useState<'BOOK' | 'SUMMARY'>('BOOK');
  const [sectionIdx, setSectionIdx] = useState<number>(0); // 0: 1-33, 1: 34-66, 2: 67-100, 3+: overflow

  const customer = state.customers.find((c) => c.id === customerId);
  const loan = state.loans.find((l) => l.customerId === customerId);

  const summary = useMemo(() => {
    if (!customer || !loan) return null;
    const insts = state.installments.filter((i) => i.loanId === loan.id);
    const pays = state.payments.filter((p) => p.loanId === loan.id);
    return computeLoanSummary(loan, insts, pays, customer, todayISO);
  }, [state, customer, loan, todayISO]);

  const rows = useMemo(() => {
    if (!summary) return [];
    return buildNotebookLedgerRows(summary);
  }, [summary]);

  if (!customer || !loan || !summary) {
    return (
      <View style={styles.screen}>
        <Pressable onPress={onBack} style={{ padding: 16 }}>
          <Text style={{ color: COLORS.goldLight, fontWeight: '700' }}>← Back</Text>
        </Pressable>
        <Text style={{ color: COLORS.muted, padding: 16 }}>Customer ledger not found.</Text>
      </View>
    );
  }

  // Build 3 default sections (1-33, 34-66, 67-100) + extra pages if >100 rows
  const sections: Array<{ label: string; start: number; end: number }> = [
    { label: '1–33', start: 0, end: 33 },
    { label: '34–66', start: 33, end: 66 },
    { label: '67–100', start: 66, end: 100 },
  ];
  for (let start = 100; start < rows.length; start += 34) {
    const end = Math.min(rows.length, start + 34);
    sections.push({ label: `${start + 1}–${end}`, start, end });
  }

  const currentSection = sections[sectionIdx] ?? sections[0];
  const visibleRows = rows.slice(currentSection.start, currentSection.end);

  const nextUnpaid =
    summary.computedInstallments.find((ci) => ci.status !== 'PAID') ??
    summary.computedInstallments[0];

  const handleExportCSV = async () => {
    try {
      const header = ['நாள் (No)', 'தேதி (Date)', 'Expected (INR)', 'வரவு (Received)', 'பாக்கி (Balance)', 'Status'];
      const csvLines = [
        `"Account #${customer.customerNoFormatted} - ${customer.name}"`,
        `"Loan Amount: ${loan.repaymentAmount} | Upfront Deduction: ${loan.upfrontDeduction} | Type: ${loan.collectionType}"`,
        header.join(','),
        ...rows.map((r) =>
          [
            r.serialNo,
            r.dueDate ? formatDisplayDate(r.dueDate) : '',
            r.expectedAmount ?? '',
            r.receivedAmount ?? '',
            r.balanceAfter ?? '',
            r.status,
          ].join(',')
        ),
        `"TOTAL COLLECTED",${summary.totalCollected},"C/O BALANCE",${summary.outstandingBalance}`,
      ];
      const fileUri = `${FileSystem.cacheDirectory}ledger_${customer.customerNoFormatted}.csv`;
      await FileSystem.writeAsStringAsync(fileUri, '\uFEFF' + csvLines.join('\n'), {
        encoding: FileSystem.EncodingType.UTF8,
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(fileUri, { mimeType: 'text/csv', dialogTitle: 'Export Customer Ledger CSV' });
      } else {
        Alert.alert('Saved', `Ledger exported to ${fileUri}`);
      }
    } catch (err) {
      Alert.alert('Export Error', String(err));
    }
  };

  const statusColor =
    summary.accountStatus === 'COMPLETED'
      ? COLORS.paid
      : summary.accountStatus === 'OVERDUE'
      ? COLORS.missed
      : COLORS.paid;

  return (
    <View style={styles.screen}>
      {/* Top Bar matching Screens 12 & 14 */}
      <View style={styles.topBar}>
        <Pressable style={styles.backBtn} onPress={onBack}>
          <Ionicons name="arrow-back" size={20} color={COLORS.goldLight} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.topTitle}>Customer Ledger</Text>
          <Text style={styles.topSub}>தினசரி பேரேடு</Text>
        </View>
        <Pressable style={styles.exportBtn} onPress={handleExportCSV}>
          <Ionicons name="share-outline" size={18} color={COLORS.goldLight} />
          <Text style={styles.exportBtnText}>CSV</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* Customer Header Card matching Screen 12 */}
        <View style={styles.profileCard}>
          <View style={styles.profileRow}>
            <View style={[styles.avatar, { backgroundColor: getAvatarColor(customer.id) }]}>
              <Text style={styles.avatarText}>{getInitials(customer.name)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.customerName}>{customer.name}</Text>
              <Text style={styles.customerMeta}>
                A/C No : {customer.customerNoFormatted} • {customer.mobile}
              </Text>
              {!!customer.place && (
                <Text style={styles.customerPlace}>{customer.place}</Text>
              )}
            </View>
            <View style={[styles.statusPill, { backgroundColor: COLORS.paidBg }]}>
              <Text style={[styles.statusPillText, { color: statusColor }]}>
                {summary.accountStatus}
              </Text>
            </View>
          </View>

          <View style={styles.loanGrid}>
            <View style={styles.loanPair}>
              <Text style={styles.loanKey}>Loan Amount</Text>
              <Text style={styles.loanVal}>{formatRupees(loan.repaymentAmount)}</Text>
            </View>
            <View style={styles.loanPair}>
              <Text style={styles.loanKey}>Upfront Deduction</Text>
              <Text style={styles.loanVal}>{formatRupees(loan.upfrontDeduction)}</Text>
            </View>
            <View style={styles.loanPair}>
              <Text style={styles.loanKey}>Collection Type</Text>
              <Text style={styles.loanVal}>
                {loan.collectionType} ({formatRupees(loan.installmentAmount)})
              </Text>
            </View>
            <View style={styles.loanPair}>
              <Text style={styles.loanKey}>Total Installments</Text>
              <Text style={styles.loanVal}>{loan.totalInstallments}</Text>
            </View>
            <View style={styles.loanPair}>
              <Text style={styles.loanKey}>Start Date</Text>
              <Text style={styles.loanVal}>{formatDisplayDate(loan.startDate)}</Text>
            </View>
            <View style={styles.loanPair}>
              <Text style={styles.loanKey}>End Date</Text>
              <Text style={styles.loanVal}>{formatDisplayDate(loan.endDate)}</Text>
            </View>
          </View>
        </View>

        {/* Collection Book / Summary tabs matching Screens 12 & 14 */}
        <View style={styles.tabBar}>
          <Pressable
            style={[styles.tabBtn, activeTab === 'BOOK' && styles.tabBtnActive]}
            onPress={() => setActiveTab('BOOK')}
          >
            <Text style={[styles.tabText, activeTab === 'BOOK' && styles.tabTextActive]}>
              Collection Book
            </Text>
          </Pressable>
          <Pressable
            style={[styles.tabBtn, activeTab === 'SUMMARY' && styles.tabBtnActive]}
            onPress={() => setActiveTab('SUMMARY')}
          >
            <Text style={[styles.tabText, activeTab === 'SUMMARY' && styles.tabTextActive]}>
              Summary
            </Text>
          </Pressable>
        </View>

        {activeTab === 'BOOK' ? (
          <>
            {/* 3-section Notebook Selector (1-33 | 34-66 | 67-100) */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {sections.map((sec, idx) => {
                  const active = idx === sectionIdx;
                  return (
                    <Pressable
                      key={sec.label}
                      style={[styles.secPill, active && styles.secPillActive]}
                      onPress={() => setSectionIdx(idx)}
                    >
                      <Text style={[styles.secPillText, active && styles.secPillTextActive]}>
                        Rows {sec.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>

            {/* Notebook Table: நாள் | தேதி | வரவு | பாக்கி */}
            <View style={styles.table}>
              <View style={styles.tableHead}>
                <Text style={[styles.th, { width: 46 }]}>நாள்{'\n'}No.</Text>
                <Text style={[styles.th, { flex: 1.3 }]}>தேதி{'\n'}Date</Text>
                <Text style={[styles.th, { flex: 1, textAlign: 'right' }]}>வரவு{'\n'}Amount</Text>
                <Text style={[styles.th, { flex: 1.1, textAlign: 'right' }]}>பாக்கி{'\n'}Balance</Text>
              </View>

              {visibleRows.map((row) => {
                const isPartial = row.status === 'PARTIAL';
                const isMissed = row.status === 'MISSED';
                const rowBg = isPartial
                  ? 'rgba(245, 158, 11, 0.14)'
                  : isMissed
                  ? 'rgba(239, 68, 68, 0.14)'
                  : 'transparent';

                return (
                  <Pressable
                    key={row.serialNo}
                    style={[styles.tr, { backgroundColor: rowBg }]}
                    disabled={!row.computed}
                    onPress={() => {
                      if (row.computed) {
                        onTapInstallment({ customer, loan, computed: row.computed });
                      }
                    }}
                  >
                    <Text style={[styles.tdNo, { width: 46 }]}>{row.serialNo}</Text>
                    <Text style={[styles.tdDate, { flex: 1.3 }]}>
                      {row.dueDate ? formatDisplayDate(row.dueDate) : '—'}
                    </Text>
                    <View style={{ flex: 1, alignItems: 'flex-end' }}>
                      {isPartial && row.receivedAmount !== null ? (
                        <View style={styles.partialPill}>
                          <Text style={styles.partialPillText}>
                            {formatRupees(row.receivedAmount)}
                          </Text>
                        </View>
                      ) : row.receivedAmount !== null ? (
                        <Text style={[styles.tdAmount, { color: COLORS.paid }]}>
                          {formatRupees(row.receivedAmount)}
                        </Text>
                      ) : isMissed ? (
                        <Text style={[styles.tdAmount, { color: COLORS.missed }]}>Missed</Text>
                      ) : (
                        <Text style={styles.tdEmpty}>—</Text>
                      )}
                    </View>
                    <Text style={[styles.tdBal, { flex: 1.1, textAlign: 'right' }]}>
                      {row.balanceAfter !== null ? formatRupees(row.balanceAfter) : '—'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : (
          /* Summary Tab */
          <View style={styles.summaryCard}>
            <View style={styles.sumLine}>
              <Text style={styles.sumKey}>Paid Installments</Text>
              <Text style={[styles.sumVal, { color: COLORS.paid }]}>{summary.paidCount}</Text>
            </View>
            <View style={styles.sumLine}>
              <Text style={styles.sumKey}>Partial Installments</Text>
              <Text style={[styles.sumVal, { color: COLORS.partial }]}>{summary.partialCount}</Text>
            </View>
            <View style={styles.sumLine}>
              <Text style={styles.sumKey}>Missed Installments</Text>
              <Text style={[styles.sumVal, { color: COLORS.missed }]}>{summary.missedCount}</Text>
            </View>
            <View style={styles.sumLine}>
              <Text style={styles.sumKey}>Upcoming Pending</Text>
              <Text style={styles.sumVal}>{summary.pendingCount}</Text>
            </View>
            <View style={styles.sumLine}>
              <Text style={styles.sumKey}>Last Installment (Adjusted)</Text>
              <Text style={styles.sumVal}>{formatRupees(loan.lastInstallmentAmount)}</Text>
            </View>
            {!!customer.notes && (
              <View style={{ marginTop: 8 }}>
                <Text style={styles.sumKey}>Notes</Text>
                <Text style={{ color: COLORS.cream, fontSize: 13, marginTop: 3 }}>
                  {customer.notes}
                </Text>
              </View>
            )}
          </View>
        )}

        {/* Bottom C/O & TOTAL Cards matching Screen 14 */}
        <View style={styles.footerGrid}>
          <View style={styles.collectedBox}>
            <Text style={styles.footerBoxLabel}>TOTAL Collected</Text>
            <Text style={styles.footerBoxValue}>{formatRupees(summary.totalCollected)}</Text>
          </View>
          <View style={styles.balanceBox}>
            <Text style={styles.footerBoxLabel}>C/O Balance</Text>
            <Text style={styles.footerBoxValue}>{formatRupees(summary.outstandingBalance)}</Text>
          </View>
        </View>

        {nextUnpaid && (
          <Pressable
            style={styles.addCollectionBtn}
            onPress={() => onTapInstallment({ customer, loan, computed: nextUnpaid })}
          >
            <Ionicons name="add-circle-outline" size={20} color="#11100C" />
            <Text style={styles.addCollectionBtnText}>+ Add Collection</Text>
          </Pressable>
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.bgCanvas,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSubtle,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.bgSurface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: {
    color: COLORS.goldLight,
    fontSize: 19,
    fontWeight: '800',
  },
  topSub: {
    color: COLORS.muted,
    fontSize: 12,
  },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    backgroundColor: COLORS.bgSurface,
  },
  exportBtnText: {
    color: COLORS.goldLight,
    fontSize: 12,
    fontWeight: '800',
  },
  content: {
    padding: 14,
    paddingBottom: 32,
  },
  profileCard: {
    backgroundColor: COLORS.bgSurface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    padding: 14,
    marginBottom: 14,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  customerName: {
    color: COLORS.goldLight,
    fontSize: 18,
    fontWeight: '800',
  },
  customerMeta: {
    color: COLORS.cream,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  customerPlace: {
    color: COLORS.subtle,
    fontSize: 12,
    marginTop: 1,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '800',
  },
  loanGrid: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderSubtle,
    gap: 6,
  },
  loanPair: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  loanKey: {
    color: COLORS.subtle,
    fontSize: 12,
    fontWeight: '600',
  },
  loanVal: {
    color: COLORS.cream,
    fontSize: 13,
    fontWeight: '800',
  },
  tabBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSubtle,
    marginBottom: 12,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 11,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabBtnActive: {
    borderBottomColor: COLORS.gold,
  },
  tabText: {
    color: COLORS.subtle,
    fontSize: 14,
    fontWeight: '700',
  },
  tabTextActive: {
    color: COLORS.goldLight,
  },
  secPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: COLORS.bgSurface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
  },
  secPillActive: {
    backgroundColor: COLORS.gold,
    borderColor: COLORS.gold,
  },
  secPillText: {
    color: COLORS.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  secPillTextActive: {
    color: '#11100C',
  },
  table: {
    backgroundColor: COLORS.bgSurface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    overflow: 'hidden',
  },
  tableHead: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.bgElevated,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderGold,
    paddingVertical: 10,
    paddingHorizontal: 10,
  },
  th: {
    color: COLORS.goldLight,
    fontSize: 11,
    fontWeight: '800',
  },
  tr: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSubtle,
  },
  tdNo: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: '700',
  },
  tdDate: {
    color: COLORS.cream,
    fontSize: 13,
    fontWeight: '600',
  },
  tdAmount: {
    fontSize: 13,
    fontWeight: '800',
  },
  tdEmpty: {
    color: COLORS.subtle,
    fontSize: 13,
  },
  tdBal: {
    color: COLORS.cream,
    fontSize: 13,
    fontWeight: '700',
  },
  partialPill: {
    backgroundColor: COLORS.partial,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  partialPillText: {
    color: '#11100C',
    fontSize: 12,
    fontWeight: '900',
  },
  summaryCard: {
    backgroundColor: COLORS.bgSurface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    padding: 16,
    gap: 10,
  },
  sumLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSubtle,
  },
  sumKey: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: '600',
  },
  sumVal: {
    color: COLORS.cream,
    fontSize: 14,
    fontWeight: '800',
  },
  footerGrid: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  collectedBox: {
    flex: 1,
    backgroundColor: COLORS.tileGreenBg,
    borderWidth: 1,
    borderColor: COLORS.tileGreenBorder,
    borderRadius: 14,
    padding: 14,
    alignItems: 'center',
  },
  balanceBox: {
    flex: 1,
    backgroundColor: COLORS.tileRedBg,
    borderWidth: 1,
    borderColor: COLORS.tileRedBorder,
    borderRadius: 14,
    padding: 14,
    alignItems: 'center',
  },
  footerBoxLabel: {
    color: 'rgba(255,255,255,0.82)',
    fontSize: 12,
    fontWeight: '700',
  },
  footerBoxValue: {
    marginTop: 4,
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '900',
  },
  addCollectionBtn: {
    marginTop: 14,
    minHeight: 52,
    borderRadius: 14,
    backgroundColor: COLORS.gold,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  addCollectionBtnText: {
    color: '#11100C',
    fontSize: 16,
    fontWeight: '800',
  },
});
