import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CalendarDays,
  CalendarRange,
  Check,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  CollectionType,
  ComputedInstallment,
  Customer,
  LedgerDatabaseState,
  Loan,
  RouteArea,
  Weekday,
} from '../types/ledger';
import {
  addDaysISO,
  computeLoanSummary,
  formatDisplayDate,
  formatLongDate,
  formatRupees,
  getISOWeekday,
  getTodayISO,
  getWeekStartMonday,
  MONTH_LABELS,
  WEEKDAY_LABELS,
} from '../engine/calculations';
import { ConfirmDialog } from './ConfirmDialog';

export type CollectionViewMode = 'HUB' | CollectionType | 'ROUTES';

interface CollectionsViewProps {
  state: LedgerDatabaseState;
  activeSection: CollectionViewMode;
  onChangeSection: (section: CollectionViewMode) => void;
  onOpenCustomersDirectory: () => void;
  onRecordRowPayment: (payload: {
    customer: Customer;
    loan: Loan;
    computed: ComputedInstallment;
  }) => void;
  onBatchMarkCollected: (
    items: Array<{
      loanId: string;
      customerId: string;
      installmentId: string;
      serialNo: number;
      amount: number;
      paymentDate: string;
    }>
  ) => void;
  onOpenLedger: (customerId: string) => void;
  onAddRoute: (name: string, area: string) => void;
  onUpdateRoute: (id: string, name: string, area: string) => void;
  onDeleteRoute: (id: string) => void;
}

const AVATAR_TONES = [
  'bg-amber-600/80 text-white',
  'bg-orange-600/80 text-white',
  'bg-emerald-600/80 text-white',
  'bg-sky-600/80 text-white',
  'bg-purple-600/80 text-white',
];

function getInitials(name: string): string {
  return (
    name
      .replace(/^\[Demo\]\s*/i, '')
      .split(' ')
      .slice(0, 2)
      .map((w) => w[0] || '')
      .join('')
      .toUpperCase() || 'MF'
  );
}

export const CollectionsView: React.FC<CollectionsViewProps> = ({
  state,
  activeSection,
  onChangeSection,
  onOpenCustomersDirectory,
  onRecordRowPayment,
  onBatchMarkCollected,
  onOpenLedger,
  onAddRoute,
  onUpdateRoute,
  onDeleteRoute,
}) => {
  const todayStr = getTodayISO();

  // Daily state
  const [dailyDate, setDailyDate] = useState(todayStr);

  // Weekly state
  const [weekMonday, setWeekMonday] = useState(getWeekStartMonday(todayStr));
  const [selectedWeekday, setSelectedWeekday] = useState<Weekday>(getISOWeekday(todayStr));
  const [selectedRouteFilter, setSelectedRouteFilter] = useState<string>('ALL');
  const [selectedWeeklyIds, setSelectedWeeklyIds] = useState<string[]>([]);

  // Route manager state
  const [routeFormOpen, setRouteFormOpen] = useState(false);
  const [editingRoute, setEditingRoute] = useState<RouteArea | null>(null);
  const [routeNameInput, setRouteNameInput] = useState('');
  const [routeAreaInput, setRouteAreaInput] = useState('');
  const [deleteRouteTarget, setDeleteRouteTarget] = useState<RouteArea | null>(null);

  // Monthly state
  const [selectedYear, setSelectedYear] = useState(Number(todayStr.slice(0, 4)));
  const [selectedMonth, setSelectedMonth] = useState(Number(todayStr.slice(5, 7)));
  const [monthlySearch, setMonthlySearch] = useState('');

  const customerMap = useMemo(
    () => new Map(state.customers.map((c) => [c.id, c])),
    [state.customers]
  );
  const routeMap = useMemo(
    () => new Map(state.routes.map((r) => [r.id, r])),
    [state.routes]
  );

  const loanSummaries = useMemo(
    () =>
      state.loans.map((loan) =>
        computeLoanSummary(
          loan,
          state.installments,
          state.payments,
          customerMap.get(loan.customerId),
          todayStr
        )
      ),
    [state.loans, state.installments, state.payments, customerMap, todayStr]
  );

  const categoryCounts = useMemo(() => {
    let daily = 0;
    let weekly = 0;
    let monthly = 0;
    const perRoute = new Map<string, number>();
    for (const s of loanSummaries) {
      if (s.status === 'INACTIVE') continue;
      if (s.loan.collectionType === 'DAILY') daily++;
      else if (s.loan.collectionType === 'WEEKLY') {
        weekly++;
        if (s.loan.routeId) {
          perRoute.set(s.loan.routeId, (perRoute.get(s.loan.routeId) || 0) + 1);
        }
      } else if (s.loan.collectionType === 'MONTHLY') monthly++;
    }
    return { daily, weekly, monthly, perRoute };
  }, [loanSummaries]);

  // 1. DAILY ROWS
  const dailyRows = useMemo(() => {
    const list: Array<{ customer: Customer; loan: Loan; computed: ComputedInstallment }> = [];
    for (const summary of loanSummaries) {
      if (summary.loan.collectionType !== 'DAILY' || summary.status === 'INACTIVE') continue;
      const customer = customerMap.get(summary.loan.customerId);
      if (!customer) continue;
      const inst = summary.installments.find((ci) => ci.installment.dueDate === dailyDate);
      if (inst) list.push({ customer, loan: summary.loan, computed: inst });
    }
    return list.sort((a, b) => a.customer.customerNo.localeCompare(b.customer.customerNo));
  }, [loanSummaries, customerMap, dailyDate]);

  // 2. WEEKLY ROWS
  const weeklyTargetDate = addDaysISO(weekMonday, selectedWeekday - 1);
  const weekSunday = addDaysISO(weekMonday, 6);

  const weeklyRows = useMemo(() => {
    const list: Array<{
      customer: Customer;
      loan: Loan;
      computed: ComputedInstallment;
      route?: RouteArea;
    }> = [];
    for (const summary of loanSummaries) {
      if (summary.loan.collectionType !== 'WEEKLY' || summary.status === 'INACTIVE') continue;
      const customer = customerMap.get(summary.loan.customerId);
      if (!customer) continue;

      const assignedWd = summary.loan.weekday ?? customer.weekday;
      if (assignedWd !== selectedWeekday) continue;

      const assignedRouteId = summary.loan.routeId ?? customer.routeId;
      if (selectedRouteFilter === 'UNASSIGNED' && assignedRouteId) continue;
      if (
        selectedRouteFilter !== 'ALL' &&
        selectedRouteFilter !== 'UNASSIGNED' &&
        assignedRouteId !== selectedRouteFilter
      ) {
        continue;
      }

      const inst = summary.installments.find((ci) => ci.installment.dueDate === weeklyTargetDate);
      if (inst) {
        list.push({
          customer,
          loan: summary.loan,
          computed: inst,
          route: assignedRouteId ? routeMap.get(assignedRouteId) : undefined,
        });
      }
    }
    return list.sort((a, b) => a.customer.customerNo.localeCompare(b.customer.customerNo));
  }, [loanSummaries, customerMap, selectedWeekday, selectedRouteFilter, weeklyTargetDate, routeMap]);

  // 3. MONTHLY ROWS
  const monthPrefix = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
  const monthlyRows = useMemo(() => {
    const q = monthlySearch.trim().toLowerCase();
    const list: Array<{ customer: Customer; loan: Loan; computed: ComputedInstallment }> = [];
    for (const summary of loanSummaries) {
      if (summary.loan.collectionType !== 'MONTHLY' || summary.status === 'INACTIVE') continue;
      const customer = customerMap.get(summary.loan.customerId);
      if (!customer) continue;
      if (
        q &&
        !customer.name.toLowerCase().includes(q) &&
        !customer.customerNo.toLowerCase().includes(q) &&
        !customer.mobile.toLowerCase().includes(q)
      ) {
        continue;
      }
      const inst = summary.installments.find((ci) => ci.installment.dueDate.startsWith(monthPrefix));
      if (inst) list.push({ customer, loan: summary.loan, computed: inst });
    }
    return list.sort((a, b) => a.customer.customerNo.localeCompare(b.customer.customerNo));
  }, [loanSummaries, customerMap, monthPrefix, monthlySearch]);

  const currentRows =
    activeSection === 'DAILY'
      ? dailyRows
      : activeSection === 'WEEKLY'
      ? weeklyRows
      : monthlyRows;

  const totals = useMemo(() => {
    let expected = 0;
    let received = 0;
    let pending = 0;
    for (const r of currentRows) {
      expected += r.computed.installment.expectedAmount;
      received += r.computed.received;
      pending += r.computed.pending;
    }
    return { expected, received, pending };
  }, [currentRows]);

  const toggleWeeklySelection = (instId: string) => {
    setSelectedWeeklyIds((prev) =>
      prev.includes(instId) ? prev.filter((id) => id !== instId) : [...prev, instId]
    );
  };

  const selectedWeeklyRows = weeklyRows.filter(
    (r) => selectedWeeklyIds.includes(r.computed.installment.id) && r.computed.pending > 0
  );
  const selectedWeeklyTotal = selectedWeeklyRows.reduce((s, r) => s + r.computed.pending, 0);

  const handleBatchMarkWeekly = () => {
    if (selectedWeeklyRows.length === 0) return;
    onBatchMarkCollected(
      selectedWeeklyRows.map((r) => ({
        loanId: r.loan.id,
        customerId: r.customer.id,
        installmentId: r.computed.installment.id,
        serialNo: r.computed.installment.serialNo,
        amount: r.computed.pending,
        paymentDate: todayStr,
      }))
    );
    setSelectedWeeklyIds([]);
  };

  const handleSaveRoute = (e: React.FormEvent) => {
    e.preventDefault();
    if (!routeNameInput.trim()) return;
    if (editingRoute) {
      onUpdateRoute(editingRoute.id, routeNameInput.trim(), routeAreaInput.trim());
    } else {
      onAddRoute(routeNameInput.trim(), routeAreaInput.trim());
    }
    setEditingRoute(null);
    setRouteNameInput('');
    setRouteAreaInput('');
    setRouteFormOpen(false);
  };

  // SCREEN 9: COLLECTIONS CATEGORIES HUB
  if (activeSection === 'HUB') {
    const categories = [
      {
        id: 'DAILY' as const,
        title: 'Daily Collection',
        subtitle: `${categoryCounts.daily} Customers · தினசரி வசூல்`,
        icon: Calendar,
        onClick: () => onChangeSection('DAILY'),
      },
      {
        id: 'WEEKLY' as const,
        title: 'Weekly Collection',
        subtitle: `${categoryCounts.weekly} Customers · வாராந்திர வசூல்`,
        icon: CalendarRange,
        onClick: () => onChangeSection('WEEKLY'),
      },
      {
        id: 'MONTHLY' as const,
        title: 'Monthly Collection',
        subtitle: `${categoryCounts.monthly} Customers · மாதாந்திர வசூல்`,
        icon: CalendarDays,
        onClick: () => onChangeSection('MONTHLY'),
      },
      {
        id: 'ROUTES' as const,
        title: 'Area / Route Wise',
        subtitle: `${state.routes.length} Areas · Manage collection by place`,
        icon: MapPin,
        onClick: () => onChangeSection('ROUTES'),
      },
      {
        id: 'ALL_CUSTOMERS' as const,
        title: 'All Customers',
        subtitle: `${state.customers.length} Accounts · View and search all records`,
        icon: Users,
        onClick: onOpenCustomersDirectory,
      },
    ];

    return (
      <div className="space-y-5 pb-8 max-w-2xl mx-auto">
        <div>
          <h2 className="text-2xl font-bold text-[#F0CB6B]">Collections</h2>
          <p className="text-xs text-[#8E8778]">வசூல் பிரிவுகள் · Choose a collection mode</p>
        </div>

        <div className="space-y-3">
          {categories.map((cat) => {
            const Icon = cat.icon;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={cat.onClick}
                className="w-full min-h-[76px] rounded-2xl bg-[#121216] border border-[#D4A83A]/25 hover:border-[#F0CB6B]/70 px-5 py-4 flex items-center justify-between gap-4 text-left active:scale-[0.99] transition-all"
              >
                <div className="flex items-center gap-4">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#D4A83A]/15 text-[#F0CB6B]">
                    <Icon className="h-6 w-6" />
                  </div>
                  <div>
                    <p className="text-base font-bold text-[#F3E8D0]">{cat.title}</p>
                    <p className="text-xs text-[#8E8778] mt-0.5">{cat.subtitle}</p>
                  </div>
                </div>
                <ChevronRight className="h-5 w-5 text-[#D4A83A] shrink-0" />
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // SCREEN 11: DEDICATED MANAGE AREAS / ROUTES SCREEN
  if (activeSection === 'ROUTES') {
    return (
      <div className="space-y-5 pb-8 max-w-2xl mx-auto">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onChangeSection('HUB')}
            aria-label="Back to Collections"
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#121216] border border-white/10 text-[#F0CB6B]"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h2 className="text-2xl font-bold text-[#F0CB6B]">Manage Areas / Routes</h2>
            <p className="text-xs text-[#8E8778]">Different places on different weekdays</p>
          </div>
        </div>

        {routeFormOpen && (
          <form
            onSubmit={handleSaveRoute}
            className="rounded-2xl bg-[#121216] border border-[#D4A83A]/35 p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#F0CB6B]">
                {editingRoute ? 'Edit Area / Route' : 'Add New Area / Route'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setRouteFormOpen(false);
                  setEditingRoute(null);
                  setRouteNameInput('');
                  setRouteAreaInput('');
                }}
                className="text-[#8E8778] hover:text-[#F3E8D0]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={routeNameInput}
                onChange={(e) => setRouteNameInput(e.target.value)}
                placeholder="Area / Route name (e.g. Trichy - Main)"
                className="min-h-[46px] rounded-xl bg-[#1A1A20] border border-white/10 px-4 text-sm text-[#F3E8D0] placeholder:text-[#8E8778] focus:border-[#F0CB6B] focus:outline-none"
              />
              <input
                type="text"
                value={routeAreaInput}
                onChange={(e) => setRouteAreaInput(e.target.value)}
                placeholder="Zone / Landmark"
                className="min-h-[46px] rounded-xl bg-[#1A1A20] border border-white/10 px-4 text-sm text-[#F3E8D0] placeholder:text-[#8E8778] focus:border-[#F0CB6B] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[46px] rounded-xl btn-gold-metallic text-sm font-bold"
            >
              {editingRoute ? 'Update Area' : 'Save New Area'}
            </button>
          </form>
        )}

        <div className="space-y-3">
          {state.routes.length === 0 ? (
            <div className="rounded-2xl bg-[#121216] border border-white/8 p-8 text-center text-sm text-[#8E8778]">
              No areas added yet. Tap &ldquo;+ Add New Area&rdquo; below.
            </div>
          ) : (
            state.routes.map((r) => {
              const count = categoryCounts.perRoute.get(r.id) || 0;
              return (
                <div
                  key={r.id}
                  onClick={() => {
                    setSelectedRouteFilter(r.id);
                    onChangeSection('WEEKLY');
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedRouteFilter(r.id);
                      onChangeSection('WEEKLY');
                    }
                  }}
                  className="rounded-2xl bg-[#121216] border border-[#D4A83A]/20 hover:border-[#F0CB6B]/60 px-5 py-4 flex items-center justify-between gap-3 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#D4A83A]/15 text-[#F0CB6B]">
                      <MapPin className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-base font-bold text-[#F3E8D0] truncate">{r.name}</p>
                      <p className="text-xs text-[#8E8778]">
                        {count} Customer{count === 1 ? '' : 's'}
                        {r.area ? ` · ${r.area}` : ''}
                      </p>
                    </div>
                  </div>
                  <div
                    className="flex items-center gap-1.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      aria-label={`Edit ${r.name}`}
                      onClick={() => {
                        setEditingRoute(r);
                        setRouteNameInput(r.name);
                        setRouteAreaInput(r.area);
                        setRouteFormOpen(true);
                      }}
                      className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1A1A20] text-[#C8BFA8] hover:text-[#F0CB6B]"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${r.name}`}
                      onClick={() => setDeleteRouteTarget(r)}
                      className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1A1A20] text-[#C8BFA8] hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingRoute(null);
            setRouteNameInput('');
            setRouteAreaInput('');
            setRouteFormOpen(true);
          }}
          className="w-full min-h-[52px] rounded-xl btn-gold-metallic text-base font-bold flex items-center justify-center gap-2"
        >
          <Plus className="h-5 w-5" strokeWidth={2.5} />
          Add New Area
        </button>

        <ConfirmDialog
          open={Boolean(deleteRouteTarget)}
          tone="danger"
          title="Delete Area / Route"
          message={`Remove "${deleteRouteTarget?.name}"? Weekly customers assigned to it keep their full history and move to Unassigned.`}
          confirmLabel="Delete Area"
          onConfirm={() => {
            if (deleteRouteTarget) {
              onDeleteRoute(deleteRouteTarget.id);
              if (selectedRouteFilter === deleteRouteTarget.id) setSelectedRouteFilter('ALL');
            }
            setDeleteRouteTarget(null);
          }}
          onCancel={() => setDeleteRouteTarget(null)}
        />
      </div>
    );
  }

  // DAILY / WEEKLY / MONTHLY ACTIVE VIEWS
  return (
    <div className="space-y-5 pb-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onChangeSection('HUB')}
            aria-label="All categories"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#121216] border border-white/10 text-[#F0CB6B]"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#F0CB6B]">
              {activeSection === 'DAILY'
                ? 'Daily Collection'
                : activeSection === 'WEEKLY'
                ? 'Weekly Collection'
                : 'Monthly Collection'}
            </h2>
            <p className="text-xs text-[#8E8778]">Tap a customer to edit amount or void</p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#121216] border border-white/10">
          {(
            [
              { id: 'DAILY', label: 'Daily' },
              { id: 'WEEKLY', label: 'Weekly' },
              { id: 'MONTHLY', label: 'Monthly' },
            ] as const
          ).map((sec) => (
            <button
              key={sec.id}
              type="button"
              onClick={() => {
                setSelectedWeeklyIds([]);
                onChangeSection(sec.id);
              }}
              className={`min-h-[38px] rounded-lg px-3 text-xs font-bold whitespace-nowrap transition-colors ${
                activeSection === sec.id
                  ? 'btn-gold-metallic'
                  : 'text-[#C8BFA8] hover:text-[#F3E8D0]'
              }`}
            >
              {sec.label}
            </button>
          ))}
        </div>
      </div>

      {/* DAILY DATE PICKER */}
      {activeSection === 'DAILY' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#121216] border border-[#D4A83A]/20 p-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Previous day"
              onClick={() => setDailyDate(addDaysISO(dailyDate, -1))}
              className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1A1A20] border border-white/10 text-[#F3E8D0]"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <input
              type="date"
              value={dailyDate}
              onChange={(e) => setDailyDate(e.target.value)}
              className="min-h-[44px] rounded-xl bg-[#1A1A20] border border-white/10 px-3.5 text-sm font-mono-num text-[#F3E8D0]"
            />
            <button
              type="button"
              aria-label="Next day"
              onClick={() => setDailyDate(addDaysISO(dailyDate, 1))}
              className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1A1A20] border border-white/10 text-[#F3E8D0]"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
          {dailyDate !== todayStr && (
            <button
              type="button"
              onClick={() => setDailyDate(todayStr)}
              className="min-h-[40px] rounded-xl border border-[#D4A83A]/35 px-3.5 text-xs font-semibold text-[#F0CB6B]"
            >
              Today
            </button>
          )}
        </div>
      )}

      {/* WEEKLY WEEKDAY PILLS + ROUTE FILTER (EXACT SCREEN 10) */}
      {activeSection === 'WEEKLY' && (
        <div className="space-y-3.5 rounded-2xl bg-[#121216] border border-[#D4A83A]/20 p-4">
          {/* Week Switcher */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              aria-label="Previous week"
              onClick={() => {
                setSelectedWeeklyIds([]);
                setWeekMonday(addDaysISO(weekMonday, -7));
              }}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1A1A20] border border-white/10 text-[#F3E8D0]"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <div className="text-center">
              <p className="font-mono-num text-sm font-bold text-[#F3E8D0]">
                {formatDisplayDate(weekMonday)} – {formatDisplayDate(weekSunday)}
              </p>
              <p className="text-[11px] text-[#8E8778]">
                {WEEKDAY_LABELS[selectedWeekday].full} ({formatLongDate(weeklyTargetDate)})
              </p>
            </div>
            <button
              type="button"
              aria-label="Next week"
              onClick={() => {
                setSelectedWeeklyIds([]);
                setWeekMonday(addDaysISO(weekMonday, 7));
              }}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1A1A20] border border-white/10 text-[#F3E8D0]"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>

          {/* 7 Weekday Date Pills */}
          <div className="grid grid-cols-7 gap-1.5">
            {([1, 2, 3, 4, 5, 6, 7] as Weekday[]).map((wd) => {
              const dateForTab = addDaysISO(weekMonday, wd - 1);
              const isSelected = selectedWeekday === wd;
              return (
                <button
                  key={wd}
                  type="button"
                  onClick={() => {
                    setSelectedWeeklyIds([]);
                    setSelectedWeekday(wd);
                  }}
                  className={`min-h-[56px] rounded-xl py-1.5 px-1 text-center transition-all ${
                    isSelected
                      ? 'btn-gold-metallic font-bold'
                      : 'bg-[#1A1A20] border border-white/8 text-[#C8BFA8]'
                  }`}
                >
                  <div className="text-xs leading-tight">{WEEKDAY_LABELS[wd].short}</div>
                  <div
                    className={`font-mono-num text-[11px] mt-1 ${
                      isSelected ? 'text-[#12100B]/85 font-bold' : 'text-[#8E8778]'
                    }`}
                  >
                    {dateForTab.slice(8, 10)}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Route / Place Dropdown + Manage Areas Button */}
          <div className="flex items-center gap-2 pt-1">
            <select
              aria-label="Route / Place"
              value={selectedRouteFilter}
              onChange={(e) => {
                setSelectedWeeklyIds([]);
                setSelectedRouteFilter(e.target.value);
              }}
              className="flex-1 min-h-[46px] rounded-xl bg-[#1A1A20] border border-[#D4A83A]/25 px-3.5 text-sm text-[#F3E8D0] focus:border-[#F0CB6B] focus:outline-none"
            >
              <option value="ALL">Route / Place: All Areas</option>
              {state.routes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
              <option value="UNASSIGNED">Unassigned Area</option>
            </select>
            <button
              type="button"
              onClick={() => onChangeSection('ROUTES')}
              className="min-h-[46px] inline-flex items-center gap-1.5 rounded-xl bg-[#1A1A20] border border-[#D4A83A]/35 px-3.5 text-xs font-bold text-[#F0CB6B] whitespace-nowrap"
            >
              <MapPin className="h-4 w-4" />
              Areas
            </button>
          </div>
        </div>
      )}

      {/* MONTHLY JAN-DEC TABS */}
      {activeSection === 'MONTHLY' && (
        <div className="space-y-3 rounded-2xl bg-[#121216] border border-[#D4A83A]/20 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Previous year"
                onClick={() => setSelectedYear((y) => y - 1)}
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1A1A20] border border-white/10 text-[#F3E8D0]"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <span className="font-mono-num text-lg font-bold text-[#F0CB6B] px-2">
                {selectedYear}
              </span>
              <button
                type="button"
                aria-label="Next year"
                onClick={() => setSelectedYear((y) => y + 1)}
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1A1A20] border border-white/10 text-[#F3E8D0]"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>

            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="h-4 w-4 text-[#8E8778] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={monthlySearch}
                onChange={(e) => setMonthlySearch(e.target.value)}
                placeholder="Search customer no, name, mobile..."
                className="w-full min-h-[44px] rounded-xl bg-[#1A1A20] border border-white/10 pl-10 pr-4 text-sm text-[#F3E8D0] placeholder:text-[#8E8778]"
              />
            </div>
          </div>

          <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-1.5 pt-2 border-t border-white/8">
            {MONTH_LABELS.map((label, idx) => {
              const mNum = idx + 1;
              const isSelected = selectedMonth === mNum;
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => setSelectedMonth(mNum)}
                  className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors ${
                    isSelected ? 'btn-gold-metallic' : 'bg-[#1A1A20] text-[#C8BFA8]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Totals Strip */}
      <div className="grid grid-cols-3 gap-3 rounded-2xl bg-[#121216] border border-[#D4A83A]/20 p-4">
        <div>
          <p className="text-xs text-[#8E8778]">Expected</p>
          <p className="mt-1 font-mono-num text-base sm:text-lg font-bold text-[#F3E8D0]">
            {formatRupees(totals.expected)}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#8E8778]">Received (வரவு)</p>
          <p className="mt-1 font-mono-num text-base sm:text-lg font-bold text-emerald-400">
            {formatRupees(totals.received)}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#8E8778]">Pending (பாக்கி)</p>
          <p className="mt-1 font-mono-num text-base sm:text-lg font-bold text-amber-400">
            {formatRupees(totals.pending)}
          </p>
        </div>
      </div>

      {/* Collection Rows */}
      <div className="rounded-2xl bg-[#121216] border border-white/10 overflow-hidden">
        {currentRows.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm text-[#C8BFA8]">
              No {activeSection.toLowerCase()} installments due for this selection.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-white/8">
            {currentRows.map((row, idx) => {
              const { customer, loan, computed } = row;
              const route = 'route' in row ? (row.route as RouteArea | undefined) : undefined;
              const isChecked = selectedWeeklyIds.includes(computed.installment.id);
              const avatarTone = AVATAR_TONES[idx % AVATAR_TONES.length];

              const statusMeta =
                computed.status === 'PAID'
                  ? { label: 'Paid', color: 'text-emerald-400' }
                  : computed.status === 'PARTIAL'
                  ? { label: 'Partial', color: 'text-amber-400' }
                  : computed.status === 'MISSED'
                  ? { label: 'Missed', color: 'text-red-400' }
                  : { label: 'Pending', color: 'text-[#C8BFA8]' };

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
                  className="flex items-center justify-between gap-3 px-4 sm:px-5 py-4 hover:bg-white/[0.03] cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenLedger(customer.id);
                      }}
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full font-mono-num text-xs font-bold ${avatarTone}`}
                    >
                      {getInitials(customer.name)}
                    </button>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-xs font-bold text-[#F0CB6B]">
                          #{customer.customerNo}
                        </span>
                        <span className="text-sm sm:text-base font-bold text-[#F3E8D0] truncate">
                          {customer.name}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[#8E8778] truncate">
                        {formatRupees(computed.installment.expectedAmount)}
                        {activeSection === 'WEEKLY' ? ' (Week)' : ''}
                        {route ? ` · ${route.name}` : customer.place ? ` · ${customer.place}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <p className="font-mono-num text-sm font-bold text-[#F3E8D0]">
                        {formatRupees(computed.received)}
                        <span className="text-xs font-normal text-[#8E8778]">
                          /{formatRupees(computed.installment.expectedAmount)}
                        </span>
                      </p>
                      <p className={`text-xs font-semibold ${statusMeta.color}`}>
                        {statusMeta.label}
                      </p>
                    </div>

                    {/* Weekly Quick Multi-Select Checkbox (Exact Screen 10) */}
                    {activeSection === 'WEEKLY' && computed.pending > 0 && (
                      <button
                        type="button"
                        aria-label={`Select ${customer.name} for batch collection`}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleWeeklySelection(computed.installment.id);
                        }}
                        className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${
                          isChecked
                            ? 'bg-[#F0CB6B] border-[#F0CB6B] text-[#12100B]'
                            : 'bg-[#1A1A20] border-[#D4A83A]/40 text-transparent'
                        }`}
                      >
                        <Check className="h-5 w-5" strokeWidth={3} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Screen 10 Sticky Bottom Batch Collect Bar for Weekly */}
      {activeSection === 'WEEKLY' && selectedWeeklyRows.length > 0 && (
        <div className="rounded-2xl bg-[#121216] border border-[#F0CB6B]/45 p-4 space-y-3 shadow-2xl">
          <div className="flex items-center justify-between text-sm">
            <span className="text-[#C8BFA8]">
              Selected : <strong className="font-mono-num text-[#F3E8D0]">{selectedWeeklyRows.length}</strong>
            </span>
            <span className="text-[#C8BFA8]">
              Total :{' '}
              <strong className="font-mono-num text-lg text-[#F0CB6B]">
                {formatRupees(selectedWeeklyTotal)}
              </strong>
            </span>
          </div>
          <button
            type="button"
            onClick={handleBatchMarkWeekly}
            className="w-full min-h-[48px] rounded-xl btn-gold-metallic text-base font-bold"
          >
            Mark as Collected
          </button>
        </div>
      )}
    </div>
  );
};
