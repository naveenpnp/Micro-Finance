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
  addDaysISO,
  computeLoanSummary,
  formatDisplayDate,
  formatRupees,
  getTodayISO,
  getWeekStartMonday,
  MONTH_LABELS,
  WEEKDAY_LABELS,
} from '../engine/calculations';
import { COLORS } from '../theme';
import type { Customer, LedgerDatabaseState, Weekday } from '../types/ledger';

interface ReportsScreenProps {
  state: LedgerDatabaseState;
  onOpenLedger: (customerId: string) => void;
}

type ReportPeriod = 'DAILY' | 'WEEKLY' | 'MONTHLY';
type ReportDetail = 'SUMMARY' | 'CUSTOMERS' | 'PENDING' | 'ROUTES' | 'AUDIT';

export const ReportsScreen: React.FC<ReportsScreenProps> = ({ state, onOpenLedger }) => {
  const todayISO = getTodayISO();
  const [period, setPeriod] = useState<ReportPeriod>('DAILY');
  const [detailTab, setDetailTab] = useState<ReportDetail>('SUMMARY');
  const [selectedDate, setSelectedDate] = useState(todayISO);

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

  const allSummaries = useMemo(() => {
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

  // Compute period window
  const periodStats = useMemo(() => {
    const weekStart = getWeekStartMonday(selectedDate);
    const weekEnd = addDaysISO(weekStart, 6);
    const monthPrefix = selectedDate.slice(0, 7);

    const inPeriod = (iso: string) => {
      if (period === 'DAILY') return iso === selectedDate;
      if (period === 'WEEKLY') return iso >= weekStart && iso <= weekEnd;
      return iso.startsWith(monthPrefix);
    };

    let customersDue = 0;
    let expected = 0;
    let collected = 0;
    let pending = 0;

    const customerRows: Array<{
      customer: Customer;
      expected: number;
      collected: number;
      pending: number;
      outstanding: number;
    }> = [];

    for (const item of allSummaries) {
      if (!item.customer || item.customer.isInactive) continue;
      const matchingInsts = item.summary.computedInstallments.filter((ci) =>
        inPeriod(ci.installment.dueDate)
      );
      if (matchingInsts.length === 0) continue;

      const custExp = matchingInsts.reduce((s, ci) => s + ci.installment.expectedAmount, 0);
      const custRec = matchingInsts.reduce((s, ci) => s + ci.receivedAmount, 0);
      const custPen = matchingInsts.reduce((s, ci) => s + ci.pendingAmount, 0);

      customersDue++;
      expected += custExp;
      collected += custRec;
      pending += custPen;

      customerRows.push({
        customer: item.customer,
        expected: custExp,
        collected: custRec,
        pending: custPen,
        outstanding: item.summary.outstandingBalance,
      });
    }

    const totalPortfolioOutstanding = allSummaries.reduce(
      (s, i) => s + (i.customer?.isInactive ? 0 : i.summary.outstandingBalance),
      0
    );

    return {
      customersDue,
      expected,
      collected,
      pending,
      totalPortfolioOutstanding,
      customerRows,
      label:
        period === 'DAILY'
          ? formatDisplayDate(selectedDate)
          : period === 'WEEKLY'
          ? `${formatDisplayDate(weekStart)} to ${formatDisplayDate(weekEnd)}`
          : `${MONTH_LABELS[Number(monthPrefix.slice(5, 7)) - 1]} ${monthPrefix.slice(0, 4)}`,
    };
  }, [allSummaries, period, selectedDate]);

  const routeStats = useMemo(() => {
    const map = new Map<string, { name: string; count: number; collected: number; outstanding: number }>();
    for (const r of state.routes) {
      map.set(r.id, { name: r.name, count: 0, collected: 0, outstanding: 0 });
    }
    map.set('UNASSIGNED', { name: 'Unassigned / Non-Weekly', count: 0, collected: 0, outstanding: 0 });

    for (const item of allSummaries) {
      const key = item.loan.routeId && map.has(item.loan.routeId) ? item.loan.routeId : 'UNASSIGNED';
      const bucket = map.get(key)!;
      bucket.count++;
      bucket.collected += item.summary.totalCollected;
      bucket.outstanding += item.summary.outstandingBalance;
    }
    return Array.from(map.values()).filter((b) => b.count > 0);
  }, [allSummaries, state.routes]);

  const weekdayStats = useMemo(() => {
    return ([1, 2, 3, 4, 5, 6, 7] as Weekday[]).map((wd) => {
      const matching = allSummaries.filter(
        (i) => i.loan.collectionType === 'WEEKLY' && i.loan.weeklyWeekday === wd
      );
      return {
        weekday: wd,
        count: matching.length,
        collected: matching.reduce((s, i) => s + i.summary.totalCollected, 0),
        outstanding: matching.reduce((s, i) => s + i.summary.outstandingBalance, 0),
      };
    });
  }, [allSummaries]);

  const handleExportCSV = async () => {
    try {
      const lines = [
        `"Micro Finance Report (${period}) - ${periodStats.label}"`,
        `"Customers Due",${periodStats.customersDue},"Expected",${periodStats.expected},"Collected",${periodStats.collected},"Pending",${periodStats.pending}`,
        '',
        'A/C No,Name,Mobile,Place,Expected,Collected,Pending,Total Balance',
        ...periodStats.customerRows.map((r) =>
          [
            r.customer.customerNoFormatted,
            `"${r.customer.name.replace(/"/g, '""')}"`,
            r.customer.mobile,
            `"${r.customer.place.replace(/"/g, '""')}"`,
            r.expected,
            r.collected,
            r.pending,
            r.outstanding,
          ].join(',')
        ),
      ];
      const uri = `${FileSystem.cacheDirectory}micro_finance_${period.toLowerCase()}_report.csv`;
      await FileSystem.writeAsStringAsync(uri, '\uFEFF' + lines.join('\n'), {
        encoding: FileSystem.EncodingType.UTF8,
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'text/csv', dialogTitle: 'Export Report CSV' });
      } else {
        Alert.alert('Exported', `Saved report to ${uri}`);
      }
    } catch (err) {
      Alert.alert('Export Failed', String(err));
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Reports</Text>
      <Text style={styles.subtitle}>அறிக்கைகள் — Live calculated from local ledger</Text>

      {/* Daily / Weekly / Monthly segmented bar matching Screen 15 */}
      <View style={styles.segBar}>
        {(['DAILY', 'WEEKLY', 'MONTHLY'] as ReportPeriod[]).map((p) => {
          const active = period === p;
          return (
            <Pressable
              key={p}
              style={[styles.segBtn, active && styles.segBtnActive]}
              onPress={() => setPeriod(p)}
            >
              <Text style={[styles.segText, active && styles.segTextActive]}>
                {p.charAt(0) + p.slice(1).toLowerCase()}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Date Navigation */}
      <View style={styles.dateBar}>
        <Pressable
          style={styles.navArrow}
          onPress={() =>
            setSelectedDate((d) =>
              addDaysISO(d, period === 'DAILY' ? -1 : period === 'WEEKLY' ? -7 : -30)
            )
          }
        >
          <Ionicons name="chevron-back" size={18} color={COLORS.goldLight} />
        </Pressable>
        <Pressable onPress={() => setSelectedDate(todayISO)}>
          <Text style={styles.dateLabel}>Date: {periodStats.label}</Text>
        </Pressable>
        <Pressable
          style={styles.navArrow}
          onPress={() =>
            setSelectedDate((d) =>
              addDaysISO(d, period === 'DAILY' ? 1 : period === 'WEEKLY' ? 7 : 30)
            )
          }
        >
          <Ionicons name="chevron-forward" size={18} color={COLORS.goldLight} />
        </Pressable>
      </View>

      {/* 2x2 Vibrant Summary Tiles matching Screen 15 */}
      <View style={styles.tileGrid}>
        <View style={[styles.tile, { backgroundColor: COLORS.tileBlueBg, borderColor: COLORS.tileBlueBorder }]}>
          <Text style={styles.tileLabel}>Customers</Text>
          <Text style={styles.tileValue}>{periodStats.customersDue}</Text>
        </View>
        <View style={[styles.tile, { backgroundColor: COLORS.tileGreenBg, borderColor: COLORS.tileGreenBorder }]}>
          <Text style={styles.tileLabel}>Collected</Text>
          <Text style={styles.tileValueMoney} numberOfLines={1} adjustsFontSizeToFit>
            {formatRupees(periodStats.collected)}
          </Text>
        </View>
        <View style={[styles.tile, { backgroundColor: COLORS.tileRedBg, borderColor: COLORS.tileRedBorder }]}>
          <Text style={styles.tileLabel}>Pending</Text>
          <Text style={styles.tileValueMoney} numberOfLines={1} adjustsFontSizeToFit>
            {formatRupees(periodStats.pending)}
          </Text>
        </View>
        <View style={[styles.tile, { backgroundColor: COLORS.tilePurpleBg, borderColor: COLORS.tilePurpleBorder }]}>
          <Text style={styles.tileLabel}>Total Due</Text>
          <Text style={styles.tileValueMoney} numberOfLines={1} adjustsFontSizeToFit>
            {formatRupees(periodStats.totalPortfolioOutstanding)}
          </Text>
        </View>
      </View>

      {/* Report Detail Selector matching Screen 15 menu list */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(
            [
              { id: 'SUMMARY', label: 'Collection Summary' },
              { id: 'CUSTOMERS', label: 'Customer Wise' },
              { id: 'PENDING', label: 'Pending' },
              { id: 'ROUTES', label: 'Route / Weekday' },
              { id: 'AUDIT', label: 'Audit Log' },
            ] as Array<{ id: ReportDetail; label: string }>
          ).map((tab) => {
            const active = detailTab === tab.id;
            return (
              <Pressable
                key={tab.id}
                style={[styles.detailPill, active && styles.detailPillActive]}
                onPress={() => setDetailTab(tab.id)}
              >
                <Text style={[styles.detailPillText, active && styles.detailPillTextActive]}>
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      {/* Detail Content */}
      <View style={styles.detailCard}>
        {detailTab === 'SUMMARY' && (
          <View style={{ gap: 10 }}>
            <View style={styles.rowPair}>
              <Text style={styles.pairKey}>Expected in Period</Text>
              <Text style={styles.pairVal}>{formatRupees(periodStats.expected)}</Text>
            </View>
            <View style={styles.rowPair}>
              <Text style={styles.pairKey}>Collected in Period</Text>
              <Text style={[styles.pairVal, { color: COLORS.paid }]}>
                {formatRupees(periodStats.collected)}
              </Text>
            </View>
            <View style={styles.rowPair}>
              <Text style={styles.pairKey}>Pending in Period</Text>
              <Text style={[styles.pairVal, { color: COLORS.missed }]}>
                {formatRupees(periodStats.pending)}
              </Text>
            </View>
            <View style={styles.rowPair}>
              <Text style={styles.pairKey}>Active Payments Logged</Text>
              <Text style={styles.pairVal}>
                {state.payments.filter((p) => p.status === 'ACTIVE').length}
              </Text>
            </View>
            <View style={styles.rowPair}>
              <Text style={styles.pairKey}>Voided Payments (Audit Kept)</Text>
              <Text style={[styles.pairVal, { color: COLORS.partial }]}>
                {state.payments.filter((p) => p.status === 'VOIDED').length}
              </Text>
            </View>
          </View>
        )}

        {(detailTab === 'CUSTOMERS' || detailTab === 'PENDING') && (
          <View style={{ gap: 10 }}>
            {periodStats.customerRows
              .filter((r) => (detailTab === 'PENDING' ? r.pending > 0 : true))
              .map((r) => (
                <Pressable
                  key={r.customer.id}
                  style={styles.listRow}
                  onPress={() => onOpenLedger(r.customer.id)}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.listName}>
                      #{r.customer.customerNoFormatted} {r.customer.name}
                    </Text>
                    <Text style={styles.listSub}>
                      Exp: {formatRupees(r.expected)} • Rcvd: {formatRupees(r.collected)}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text
                      style={[
                        styles.listAmt,
                        { color: r.pending > 0 ? COLORS.missed : COLORS.paid },
                      ]}
                    >
                      {r.pending > 0 ? `Due ${formatRupees(r.pending)}` : 'Paid'}
                    </Text>
                    <Text style={styles.listSub}>Bal: {formatRupees(r.outstanding)}</Text>
                  </View>
                </Pressable>
              ))}
            {periodStats.customerRows.filter((r) =>
              detailTab === 'PENDING' ? r.pending > 0 : true
            ).length === 0 && (
              <Text style={styles.emptyText}>No records in this view.</Text>
            )}
          </View>
        )}

        {detailTab === 'ROUTES' && (
          <View style={{ gap: 14 }}>
            <Text style={styles.subHeading}>By Area / Route</Text>
            {routeStats.map((r) => (
              <View key={r.name} style={styles.listRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.listName}>{r.name}</Text>
                  <Text style={styles.listSub}>{r.count} accounts</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[styles.listAmt, { color: COLORS.paid }]}>
                    {formatRupees(r.collected)}
                  </Text>
                  <Text style={styles.listSub}>Bal: {formatRupees(r.outstanding)}</Text>
                </View>
              </View>
            ))}

            <Text style={[styles.subHeading, { marginTop: 8 }]}>Weekly Accounts by Weekday</Text>
            {weekdayStats.map((w) => (
              <View key={w.weekday} style={styles.rowPair}>
                <Text style={styles.pairKey}>
                  {WEEKDAY_LABELS[w.weekday].full} ({w.count})
                </Text>
                <Text style={styles.pairVal}>
                  {formatRupees(w.collected)} / Bal {formatRupees(w.outstanding)}
                </Text>
              </View>
            ))}
          </View>
        )}

        {detailTab === 'AUDIT' && (
          <View style={{ gap: 10 }}>
            {state.auditLogs.slice(0, 30).map((log) => (
              <View key={log.id} style={styles.auditRow}>
                <Text style={styles.auditAction}>{log.action}</Text>
                <Text style={styles.auditSummary}>{log.summary}</Text>
                {!!log.reason && <Text style={styles.auditReason}>Reason: {log.reason}</Text>}
                <Text style={styles.auditTime}>
                  {new Date(log.timestamp).toLocaleString()}
                </Text>
              </View>
            ))}
          </View>
        )}
      </View>

      {/* Gold Export Button matching Screen 15 */}
      <Pressable style={styles.exportBtn} onPress={handleExportCSV}>
        <Ionicons name="download-outline" size={20} color="#11100C" />
        <Text style={styles.exportBtnText}>Export / Share CSV Report</Text>
      </Pressable>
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
    paddingBottom: 32,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: COLORS.goldLight,
  },
  subtitle: {
    fontSize: 13,
    color: COLORS.muted,
    marginBottom: 14,
  },
  segBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.bgSurface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    padding: 4,
    gap: 4,
  },
  segBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 9,
    alignItems: 'center',
  },
  segBtnActive: {
    backgroundColor: COLORS.gold,
  },
  segText: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: '700',
  },
  segTextActive: {
    color: '#11100C',
    fontWeight: '800',
  },
  dateBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.bgSurface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    padding: 8,
    marginTop: 12,
    marginBottom: 14,
  },
  navArrow: {
    width: 36,
    height: 36,
    borderRadius: 9,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateLabel: {
    color: COLORS.cream,
    fontSize: 13,
    fontWeight: '800',
  },
  tileGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 16,
  },
  tile: {
    width: '48.4%',
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
  },
  tileLabel: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 12,
    fontWeight: '700',
  },
  tileValue: {
    marginTop: 4,
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '900',
  },
  tileValueMoney: {
    marginTop: 4,
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '900',
  },
  detailPill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: COLORS.bgSurface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
  },
  detailPillActive: {
    backgroundColor: COLORS.gold,
    borderColor: COLORS.gold,
  },
  detailPillText: {
    color: COLORS.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  detailPillTextActive: {
    color: '#11100C',
  },
  detailCard: {
    backgroundColor: COLORS.bgSurface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    padding: 14,
  },
  rowPair: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSubtle,
  },
  pairKey: {
    color: COLORS.muted,
    fontSize: 13,
  },
  pairVal: {
    color: COLORS.cream,
    fontSize: 13,
    fontWeight: '800',
  },
  subHeading: {
    color: COLORS.goldLight,
    fontSize: 14,
    fontWeight: '800',
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSubtle,
  },
  listName: {
    color: COLORS.cream,
    fontSize: 14,
    fontWeight: '700',
  },
  listSub: {
    color: COLORS.subtle,
    fontSize: 11,
    marginTop: 2,
  },
  listAmt: {
    fontSize: 14,
    fontWeight: '800',
  },
  auditRow: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSubtle,
  },
  auditAction: {
    color: COLORS.goldLight,
    fontSize: 11,
    fontWeight: '800',
  },
  auditSummary: {
    color: COLORS.cream,
    fontSize: 13,
    marginTop: 2,
  },
  auditReason: {
    color: COLORS.partial,
    fontSize: 12,
    marginTop: 2,
  },
  auditTime: {
    color: COLORS.subtle,
    fontSize: 11,
    marginTop: 2,
  },
  emptyText: {
    color: COLORS.subtle,
    textAlign: 'center',
    paddingVertical: 12,
  },
  exportBtn: {
    marginTop: 16,
    minHeight: 52,
    borderRadius: 14,
    backgroundColor: COLORS.gold,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  exportBtnText: {
    color: '#11100C',
    fontSize: 15,
    fontWeight: '800',
  },
});
