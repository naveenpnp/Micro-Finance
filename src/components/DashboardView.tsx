import React from 'react';
import {
  BarChart3,
  Calendar,
  CalendarDays,
  CalendarRange,
  Cloud,
  CloudOff,
  IndianRupee,
  RefreshCw,
  UserPlus,
} from 'lucide-react';
import type { ComputedInstallment, Customer, LedgerDatabaseState, Loan } from '../types/ledger';
import {
  computeDashboardMetrics,
  formatLongDate,
  formatRupees,
  getTodayISO,
} from '../engine/calculations';

interface DashboardViewProps {
  state: LedgerDatabaseState;
  onAddCustomer: () => void;
  onNavigateCollect: (tab: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'HUB') => void;
  onNavigateReports: () => void;
  onOpenLedger: (customerId: string) => void;
  onRecordRowPayment: (payload: {
    customer: Customer;
    loan: Loan;
    computed: ComputedInstallment;
  }) => void;
  onOpenBackupSettings: () => void;
  onTriggerBackupNow: () => void;
  isBackingUp: boolean;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  state,
  onAddCustomer,
  onNavigateCollect,
  onNavigateReports,
  onOpenLedger,
  onRecordRowPayment,
  onOpenBackupSettings,
  onTriggerBackupNow,
  isBackingUp,
}) => {
  const todayStr = getTodayISO();
  const metrics = computeDashboardMetrics(state, todayStr);
  const unsyncedChanges = Math.max(
    0,
    (state.settings.pendingChangesCount || 0) - (state.settings.lastBackedUpChangeCount || 0)
  );

  const backupStatusText = (() => {
    if (!state.settings.driveConnected) return 'Local-only (Drive backup off)';
    switch (state.settings.backupStatus) {
      case 'SUCCESSFUL':
        return 'Backed up';
      case 'PENDING':
        return unsyncedChanges > 0 ? `Pending (${unsyncedChanges})` : 'Pending';
      case 'NEEDS_PERMISSION':
        return 'Needs permission';
      case 'FAILED':
        return 'Backup failed';
      default:
        return 'Ready';
    }
  })();

  const backupStatusColor = (() => {
    if (!state.settings.driveConnected) return 'text-[#8E8778]';
    switch (state.settings.backupStatus) {
      case 'SUCCESSFUL':
        return 'text-emerald-400';
      case 'PENDING':
        return 'text-amber-400';
      case 'NEEDS_PERMISSION':
      case 'FAILED':
        return 'text-red-400';
      default:
        return 'text-[#C8BFA8]';
    }
  })();

  return (
    <div className="space-y-6 pb-8">
      {/* Top Date & Backup Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F0CB6B]">
            {state.settings.accountHolderName
              ? `Welcome, ${state.settings.accountHolderName}`
              : 'Dashboard'}
          </h2>
          <p className="mt-0.5 text-sm text-[#C8BFA8]">
            {formatLongDate(todayStr)} · தினசரி வசூல் சுருக்கம்
          </p>
        </div>

        <div className="flex items-center gap-3 rounded-2xl bg-[#121216] border border-[#D4A83A]/20 px-4 py-2.5">
          {state.settings.driveConnected ? (
            <Cloud className="h-4 w-4 text-[#D4A83A] shrink-0" />
          ) : (
            <CloudOff className="h-4 w-4 text-[#8E8778] shrink-0" />
          )}
          <div className="text-xs">
            <span className={`font-semibold ${backupStatusColor}`}>{backupStatusText}</span>
            {state.settings.lastBackupAt && (
              <span className="text-[#8E8778]">
                {' '}
                ·{' '}
                {new Date(state.settings.lastBackupAt).toLocaleTimeString('en-IN', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            )}
          </div>
          {state.settings.driveConnected ? (
            <button
              type="button"
              disabled={isBackingUp}
              onClick={onTriggerBackupNow}
              className="ml-auto flex items-center gap-1.5 rounded-lg bg-[#1A1A20] border border-[#D4A83A]/35 px-3 py-1.5 text-xs font-semibold text-[#F0CB6B] hover:bg-[#D4A83A]/15 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isBackingUp ? 'animate-spin' : ''}`} />
              Backup
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenBackupSettings}
              className="ml-auto text-xs font-semibold text-[#F0CB6B] hover:underline whitespace-nowrap"
            >
              Setup Drive
            </button>
          )}
        </div>
      </div>

      {/* Signature 4 Color-Coded Stat Tiles (Matching Screen 3 of Reference Image) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl bg-gradient-to-br from-[#6138B8] to-[#3B1E78] border border-purple-300/20 p-4 sm:p-5 shadow-lg">
          <p className="text-xs sm:text-sm font-medium text-purple-100/90">Total Customers</p>
          <p className="mt-2 font-mono-num text-3xl sm:text-4xl font-bold text-white">
            {metrics.totalCustomers}
          </p>
          <p className="mt-1 text-xs text-purple-200/80">
            {metrics.completedLoans} completed
          </p>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-[#208344] to-[#115027] border border-emerald-300/20 p-4 sm:p-5 shadow-lg">
          <p className="text-xs sm:text-sm font-medium text-emerald-100/90">Active Loans</p>
          <p className="mt-2 font-mono-num text-3xl sm:text-4xl font-bold text-white">
            {metrics.activeLoans}
          </p>
          <p className="mt-1 text-xs text-emerald-200/80">
            {metrics.overdueLoans > 0 ? `${metrics.overdueLoans} overdue` : 'All running'}
          </p>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-[#2860C2] to-[#163878] border border-blue-300/20 p-4 sm:p-5 shadow-lg">
          <p className="text-xs sm:text-sm font-medium text-blue-100/90">Today&apos;s Collection</p>
          <p className="mt-2 font-mono-num text-2xl sm:text-3xl font-bold text-white truncate">
            {formatRupees(metrics.todayCollection)}
          </p>
          <p className="mt-1 text-xs text-blue-200/80">
            Month: {formatRupees(metrics.monthCollection)}
          </p>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-[#B82D2D] to-[#741818] border border-red-300/20 p-4 sm:p-5 shadow-lg">
          <p className="text-xs sm:text-sm font-medium text-red-100/90">Today&apos;s Pending</p>
          <p className="mt-2 font-mono-num text-2xl sm:text-3xl font-bold text-white truncate">
            {formatRupees(metrics.todayPending)}
          </p>
          <p className="mt-1 text-xs text-red-200/80">
            Total பாக்கி: {formatRupees(metrics.totalOutstanding)}
          </p>
        </div>
      </div>

      {/* Quick Actions 3x2 Grid (Exact Layout from Screen 3) */}
      <section className="space-y-3">
        <h3 className="text-base font-bold text-[#F3E8D0]">Quick Actions</h3>
        <div className="grid grid-cols-3 lg:grid-cols-6 gap-3">
          <button
            type="button"
            onClick={onAddCustomer}
            className="min-h-[92px] rounded-2xl bg-[#121216] border border-[#D4A83A]/30 hover:border-[#F0CB6B] p-3.5 flex flex-col items-center justify-center gap-2 text-center active:scale-[0.98] transition-all"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#D4A83A]/15 text-[#F0CB6B]">
              <UserPlus className="h-5 w-5" />
            </div>
            <span className="text-xs font-semibold text-[#F3E8D0] leading-tight">
              Add Customer
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateCollect('HUB')}
            className="min-h-[92px] rounded-2xl bg-[#121216] border border-sky-400/25 hover:border-sky-400/60 p-3.5 flex flex-col items-center justify-center gap-2 text-center active:scale-[0.98] transition-all"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
              <IndianRupee className="h-5 w-5" />
            </div>
            <span className="text-xs font-semibold text-[#F3E8D0] leading-tight">
              Collection
            </span>
          </button>

          <button
            type="button"
            onClick={onNavigateReports}
            className="min-h-[92px] rounded-2xl bg-[#121216] border border-amber-400/25 hover:border-amber-400/60 p-3.5 flex flex-col items-center justify-center gap-2 text-center active:scale-[0.98] transition-all"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <BarChart3 className="h-5 w-5" />
            </div>
            <span className="text-xs font-semibold text-[#F3E8D0] leading-tight">
              Reports
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateCollect('DAILY')}
            className="min-h-[92px] rounded-2xl bg-[#121216] border border-[#D4A83A]/25 hover:border-[#D4A83A]/60 p-3.5 flex flex-col items-center justify-center gap-2 text-center active:scale-[0.98] transition-all"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#D4A83A]/15 text-[#D4A83A]">
              <Calendar className="h-5 w-5" />
            </div>
            <span className="text-xs font-semibold text-[#F3E8D0] leading-tight">
              Daily
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateCollect('WEEKLY')}
            className="min-h-[92px] rounded-2xl bg-[#121216] border border-purple-400/25 hover:border-purple-400/60 p-3.5 flex flex-col items-center justify-center gap-2 text-center active:scale-[0.98] transition-all"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-500/15 text-purple-400">
              <CalendarRange className="h-5 w-5" />
            </div>
            <span className="text-xs font-semibold text-[#F3E8D0] leading-tight">
              Weekly
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateCollect('MONTHLY')}
            className="min-h-[92px] rounded-2xl bg-[#121216] border border-blue-400/25 hover:border-blue-400/60 p-3.5 flex flex-col items-center justify-center gap-2 text-center active:scale-[0.98] transition-all"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/15 text-blue-400">
              <CalendarDays className="h-5 w-5" />
            </div>
            <span className="text-xs font-semibold text-[#F3E8D0] leading-tight">
              Monthly
            </span>
          </button>
        </div>
      </section>

      {/* Today's Collection List */}
      <section className="rounded-2xl bg-[#121216] border border-[#D4A83A]/20 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/8">
          <div>
            <h3 className="text-base font-bold text-[#F3E8D0]">
              Today&apos;s Collections ({metrics.todayDueRows.length})
            </h3>
            <p className="text-xs text-[#8E8778]">
              Tap any customer to collect · Tap account # for notebook ledger
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateCollect('DAILY')}
            className="text-xs font-semibold text-[#F0CB6B] hover:underline whitespace-nowrap"
          >
            View All
          </button>
        </div>

        {metrics.todayDueRows.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-sm text-[#C8BFA8]">No installments due today.</p>
            <button
              type="button"
              onClick={onAddCustomer}
              className="mt-3 text-sm font-semibold text-[#F0CB6B] hover:underline"
            >
              Add a customer to start collecting
            </button>
          </div>
        ) : (
          <div className="divide-y divide-white/8">
            {metrics.todayDueRows.map(({ customer, loan, computed }) => {
              const initials = customer.name
                .replace(/^\[Demo\]\s*/i, '')
                .split(' ')
                .slice(0, 2)
                .map((w) => w[0] || '')
                .join('')
                .toUpperCase();

              const statusColor =
                computed.status === 'PAID'
                  ? 'text-emerald-400'
                  : computed.status === 'PARTIAL'
                  ? 'text-amber-400'
                  : computed.status === 'MISSED'
                  ? 'text-red-400'
                  : 'text-[#C8BFA8]';

              return (
                <div
                  key={computed.installment.id}
                  onClick={() => onRecordRowPayment({ customer, loan, computed })}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onRecordRowPayment({ customer, loan, computed });
                    }
                  }}
                  className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 hover:bg-white/[0.03] cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenLedger(customer.id);
                      }}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#D4A83A]/18 border border-[#D4A83A]/40 font-mono-num text-xs font-bold text-[#F0CB6B]"
                    >
                      {initials || customer.customerNo}
                    </button>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-xs font-bold text-[#D4A83A]">
                          #{customer.customerNo}
                        </span>
                        <span className="text-sm sm:text-base font-semibold text-[#F3E8D0] truncate">
                          {customer.name}
                        </span>
                      </div>
                      <p className="text-xs text-[#8E8778] truncate">
                        {customer.place || 'No place'} · {loan.collectionType} · நாள் #{computed.installment.serialNo}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="font-mono-num text-sm font-bold text-[#F3E8D0]">
                      {formatRupees(computed.received)}{' '}
                      <span className="text-xs font-normal text-[#8E8778]">
                        / {formatRupees(computed.installment.expectedAmount)}
                      </span>
                    </p>
                    <p className={`text-xs font-semibold ${statusColor}`}>
                      {computed.status === 'PAID'
                        ? 'Paid'
                        : computed.status === 'PARTIAL'
                        ? `Partial · ${formatRupees(computed.pending)} left`
                        : computed.status === 'MISSED'
                        ? 'Missed'
                        : `Pending ${formatRupees(computed.pending)}`}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
