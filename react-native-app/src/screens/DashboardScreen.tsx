import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  computeDashboardMetrics,
  formatLongDate,
  formatRupees,
  getTodayISO,
} from '../engine/calculations';
import { COLORS, getAvatarColor, getInitials } from '../theme';
import type { ComputedInstallment, Customer, LedgerDatabaseState, Loan } from '../types/ledger';

interface DashboardScreenProps {
  state: LedgerDatabaseState;
  onAddCustomer: () => void;
  onNavigateCollect: (section: 'HUB' | 'DAILY' | 'WEEKLY' | 'MONTHLY') => void;
  onNavigateReports: () => void;
  onOpenLedger: (customerId: string) => void;
  onRecordPayment: (payload: {
    customer: Customer;
    loan: Loan;
    computed: ComputedInstallment;
  }) => void;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  state,
  onAddCustomer,
  onNavigateCollect,
  onNavigateReports,
  onOpenLedger,
  onRecordPayment,
}) => {
  const todayISO = getTodayISO();
  const metrics = useMemo(() => computeDashboardMetrics(state, todayISO), [state, todayISO]);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Header matching Screen 3 */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Dashboard</Text>
          <Text style={styles.headerDate}>{formatLongDate(todayISO)}</Text>
        </View>
        <Pressable style={styles.addHeaderBtn} onPress={onAddCustomer}>
          <Ionicons name="person-add-outline" size={18} color="#11100C" />
          <Text style={styles.addHeaderBtnText}>Add</Text>
        </Pressable>
      </View>

      {/* 2x2 Vibrant Stat Tiles matching Screen 3 */}
      <View style={styles.statGrid}>
        <View style={[styles.statTile, { backgroundColor: COLORS.tilePurpleBg, borderColor: COLORS.tilePurpleBorder }]}>
          <Text style={styles.statLabel}>Total Customers</Text>
          <Text style={styles.statValue}>{metrics.totalCustomers}</Text>
          <Text style={styles.statSub}>{metrics.completedLoans} Completed</Text>
        </View>

        <View style={[styles.statTile, { backgroundColor: COLORS.tileGreenBg, borderColor: COLORS.tileGreenBorder }]}>
          <Text style={styles.statLabel}>Active Loans</Text>
          <Text style={styles.statValue}>{metrics.activeLoans}</Text>
          <Text style={styles.statSub}>{metrics.overdueLoans} Overdue</Text>
        </View>

        <View style={[styles.statTile, { backgroundColor: COLORS.tileBlueBg, borderColor: COLORS.tileBlueBorder }]}>
          <Text style={styles.statLabel}>Today's Collection</Text>
          <Text style={styles.statValueMoney} numberOfLines={1} adjustsFontSizeToFit>
            {formatRupees(metrics.todayCollected)}
          </Text>
          <Text style={styles.statSub}>Month: {formatRupees(metrics.thisMonthCollected)}</Text>
        </View>

        <View style={[styles.statTile, { backgroundColor: COLORS.tileRedBg, borderColor: COLORS.tileRedBorder }]}>
          <Text style={styles.statLabel}>Today Pending</Text>
          <Text style={styles.statValueMoney} numberOfLines={1} adjustsFontSizeToFit>
            {formatRupees(metrics.todayPending)}
          </Text>
          <Text style={styles.statSub}>Total Due: {formatRupees(metrics.totalOutstanding)}</Text>
        </View>
      </View>

      {/* Quick Actions 3x2 grid matching Screen 3 */}
      <Text style={styles.sectionTitle}>Quick Actions</Text>
      <View style={styles.quickGrid}>
        <Pressable style={styles.quickTile} onPress={onAddCustomer}>
          <View style={[styles.quickIcon, { backgroundColor: 'rgba(212,168,58,0.16)' }]}>
            <Ionicons name="person-add" size={24} color={COLORS.goldLight} />
          </View>
          <Text style={styles.quickLabel}>Add Customer</Text>
        </Pressable>

        <Pressable style={styles.quickTile} onPress={() => onNavigateCollect('HUB')}>
          <View style={[styles.quickIcon, { backgroundColor: 'rgba(34,197,94,0.16)' }]}>
            <Ionicons name="wallet" size={24} color="#4ADE80" />
          </View>
          <Text style={styles.quickLabel}>Collection</Text>
        </Pressable>

        <Pressable style={styles.quickTile} onPress={onNavigateReports}>
          <View style={[styles.quickIcon, { backgroundColor: 'rgba(245,158,11,0.16)' }]}>
            <Ionicons name="bar-chart" size={24} color="#FBBF24" />
          </View>
          <Text style={styles.quickLabel}>Reports</Text>
        </Pressable>

        <Pressable style={styles.quickTile} onPress={() => onNavigateCollect('DAILY')}>
          <View style={[styles.quickIcon, { backgroundColor: 'rgba(212,168,58,0.16)' }]}>
            <Ionicons name="today" size={24} color={COLORS.goldLight} />
          </View>
          <Text style={styles.quickLabel}>Daily</Text>
        </Pressable>

        <Pressable style={styles.quickTile} onPress={() => onNavigateCollect('WEEKLY')}>
          <View style={[styles.quickIcon, { backgroundColor: 'rgba(139,92,246,0.20)' }]}>
            <Ionicons name="calendar" size={24} color="#C4B5FD" />
          </View>
          <Text style={styles.quickLabel}>Weekly</Text>
        </Pressable>

        <Pressable style={styles.quickTile} onPress={() => onNavigateCollect('MONTHLY')}>
          <View style={[styles.quickIcon, { backgroundColor: 'rgba(59,130,246,0.20)' }]}>
            <Ionicons name="calendar-number" size={24} color="#93C5FD" />
          </View>
          <Text style={styles.quickLabel}>Monthly</Text>
        </Pressable>
      </View>

      {/* Today's Collection List */}
      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>Today's Due ({metrics.todayDueItems.length})</Text>
        <Pressable onPress={() => onNavigateCollect('DAILY')}>
          <Text style={styles.linkText}>View All →</Text>
        </Pressable>
      </View>

      {metrics.todayDueItems.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>No installments scheduled for today</Text>
          <Text style={styles.emptySub}>
            Tap "Add Customer" or open Collect to manage Daily, Weekly, or Monthly accounts.
          </Text>
        </View>
      ) : (
        <View style={styles.dueList}>
          {metrics.todayDueItems.map(({ customer, loan, computed }) => {
            const statusColor =
              computed.status === 'PAID'
                ? COLORS.paid
                : computed.status === 'PARTIAL'
                ? COLORS.partial
                : computed.status === 'MISSED'
                ? COLORS.missed
                : COLORS.goldLight;
            return (
              <Pressable
                key={computed.installment.id}
                style={styles.dueRow}
                onPress={() => onRecordPayment({ customer, loan, computed })}
              >
                <View style={[styles.avatar, { backgroundColor: getAvatarColor(customer.id) }]}>
                  <Text style={styles.avatarText}>{getInitials(customer.name)}</Text>
                </View>
                <View style={styles.dueInfo}>
                  <View style={styles.dueTopLine}>
                    <Text style={styles.dueNo}>#{customer.customerNoFormatted}</Text>
                    <Text style={styles.dueName} numberOfLines={1}>
                      {customer.name}
                    </Text>
                  </View>
                  <Text style={styles.dueSub} numberOfLines={1}>
                    {customer.place || 'No area'} • {loan.collectionType}
                  </Text>
                </View>
                <View style={styles.dueRight}>
                  <Text style={styles.dueAmount}>
                    {formatRupees(computed.installment.expectedAmount)}
                  </Text>
                  <Text style={[styles.dueStatus, { color: statusColor }]}>
                    {computed.status === 'PARTIAL'
                      ? `Paid ${formatRupees(computed.receivedAmount)}`
                      : computed.status}
                  </Text>
                </View>
                <Pressable
                  style={styles.ledgerIconBtn}
                  onPress={() => onOpenLedger(customer.id)}
                  hitSlop={8}
                >
                  <Ionicons name="book-outline" size={18} color={COLORS.goldLight} />
                </Pressable>
              </Pressable>
            );
          })}
        </View>
      )}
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
    paddingBottom: 28,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  headerTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: COLORS.goldLight,
  },
  headerDate: {
    marginTop: 2,
    fontSize: 13,
    color: COLORS.muted,
    fontWeight: '600',
  },
  addHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.gold,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  addHeaderBtnText: {
    color: '#11100C',
    fontSize: 14,
    fontWeight: '800',
  },
  statGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 20,
  },
  statTile: {
    width: '48.4%',
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
  },
  statLabel: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 12,
    fontWeight: '700',
  },
  statValue: {
    marginTop: 6,
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '900',
  },
  statValueMoney: {
    marginTop: 6,
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '900',
  },
  statSub: {
    marginTop: 4,
    color: 'rgba(255,255,255,0.72)',
    fontSize: 11,
    fontWeight: '600',
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.cream,
    marginBottom: 12,
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 22,
  },
  quickTile: {
    width: '31.2%',
    backgroundColor: COLORS.bgSurface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    paddingVertical: 14,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 8,
  },
  quickIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickLabel: {
    color: COLORS.cream,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  linkText: {
    color: COLORS.goldLight,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 12,
  },
  emptyCard: {
    backgroundColor: COLORS.bgSurface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    padding: 20,
    alignItems: 'center',
  },
  emptyTitle: {
    color: COLORS.cream,
    fontSize: 15,
    fontWeight: '700',
  },
  emptySub: {
    marginTop: 6,
    color: COLORS.subtle,
    fontSize: 13,
    textAlign: 'center',
  },
  dueList: {
    gap: 10,
  },
  dueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.bgSurface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    padding: 12,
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
  dueInfo: {
    flex: 1,
  },
  dueTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dueNo: {
    color: COLORS.goldLight,
    fontSize: 12,
    fontWeight: '800',
  },
  dueName: {
    color: COLORS.cream,
    fontSize: 15,
    fontWeight: '700',
    flexShrink: 1,
  },
  dueSub: {
    marginTop: 2,
    color: COLORS.subtle,
    fontSize: 12,
  },
  dueRight: {
    alignItems: 'flex-end',
  },
  dueAmount: {
    color: COLORS.cream,
    fontSize: 15,
    fontWeight: '800',
  },
  dueStatus: {
    marginTop: 2,
    fontSize: 11,
    fontWeight: '800',
  },
  ledgerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
