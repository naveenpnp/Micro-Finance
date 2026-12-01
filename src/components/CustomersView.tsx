import React, { useMemo, useState } from 'react';
import { BookOpen, Lock, Pencil, Plus, Power, Search, Trash2, X } from 'lucide-react';
import type {
  AccountStatus,
  CollectionType,
  Customer,
  LedgerDatabaseState,
  Weekday,
} from '../types/ledger';
import {
  computeLoanSummary,
  formatRupees,
  getTodayISO,
  WEEKDAY_LABELS,
} from '../engine/calculations';
import { verifyPin } from '../engine/cryptoBackup';
import { ConfirmDialog } from './ConfirmDialog';

interface CustomersViewProps {
  state: LedgerDatabaseState;
  onAddCustomer: () => void;
  onOpenLedger: (customerId: string) => void;
  onUpdateCustomer: (
    customerId: string,
    updates: {
      name: string;
      mobile: string;
      place: string;
      notes: string;
      routeId?: string;
      weekday?: Weekday;
    }
  ) => void;
  onToggleInactive: (customerId: string, makeInactive: boolean) => void;
  onDeleteCustomer: (customerId: string) => void;
  onSetupPinClick: () => void;
}

export const CustomersView: React.FC<CustomersViewProps> = ({
  state,
  onAddCustomer,
  onOpenLedger,
  onUpdateCustomer,
  onToggleInactive,
  onDeleteCustomer,
  onSetupPinClick,
}) => {
  const todayStr = getTodayISO();
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | CollectionType>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AccountStatus>('ALL');

  const [editTarget, setEditTarget] = useState<Customer | null>(null);
  const [editName, setEditName] = useState('');
  const [editMobile, setEditMobile] = useState('');
  const [editPlace, setEditPlace] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editRouteId, setEditRouteId] = useState('');

  const [inactivateTarget, setInactivateTarget] = useState<{
    customer: Customer;
    makeInactive: boolean;
  } | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [deletePin, setDeletePin] = useState('');
  const [deletePinError, setDeletePinError] = useState('');
  const [deletePinBusy, setDeletePinBusy] = useState(false);

  const hasPrivatePin = Boolean(state.settings.pinHash && state.settings.pinSalt);

  const handleConfirmDeleteWithPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTarget) return;
    if (!state.settings.pinHash || !state.settings.pinSalt) {
      setDeletePinError('Set your private 4-digit PIN first.');
      return;
    }
    if (!/^\d{4}$/.test(deletePin)) {
      setDeletePinError('Enter your 4-digit private PIN.');
      return;
    }
    setDeletePinBusy(true);
    setDeletePinError('');
    try {
      const ok = await verifyPin(deletePin, state.settings.pinHash, state.settings.pinSalt);
      if (!ok) {
        setDeletePinError('Incorrect Private PIN. Customer was not deleted.');
        setDeletePin('');
        return;
      }
      onDeleteCustomer(deleteTarget.id);
      setDeleteTarget(null);
      setDeletePin('');
    } finally {
      setDeletePinBusy(false);
    }
  };

  const routeMap = useMemo(
    () => new Map(state.routes.map((r) => [r.id, r])),
    [state.routes]
  );

  const enrichedCustomers = useMemo(() => {
    return state.customers
      .map((customer) => {
        const loan = state.loans.find((l) => l.customerId === customer.id);
        const summary = loan
          ? computeLoanSummary(loan, state.installments, state.payments, customer, todayStr)
          : null;
        return { customer, loan, summary };
      })
      .filter(({ customer, loan, summary }) => {
        const q = query.trim().toLowerCase();
        if (q) {
          const hit =
            customer.customerNo.toLowerCase().includes(q) ||
            customer.name.toLowerCase().includes(q) ||
            customer.mobile.toLowerCase().includes(q) ||
            customer.place.toLowerCase().includes(q);
          if (!hit) return false;
        }
        if (typeFilter !== 'ALL' && loan?.collectionType !== typeFilter) return false;
        if (statusFilter !== 'ALL' && summary?.status !== statusFilter) return false;
        return true;
      })
      .sort((a, b) => a.customer.customerNo.localeCompare(b.customer.customerNo));
  }, [state.customers, state.loans, state.installments, state.payments, query, typeFilter, statusFilter, todayStr]);

  const openEditModal = (c: Customer) => {
    setEditTarget(c);
    setEditName(c.name);
    setEditMobile(c.mobile);
    setEditPlace(c.place);
    setEditNotes(c.notes);
    setEditRouteId(c.routeId || '');
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget || !editName.trim() || !editMobile.trim()) return;
    onUpdateCustomer(editTarget.id, {
      name: editName.trim(),
      mobile: editMobile.trim(),
      place: editPlace.trim(),
      notes: editNotes.trim(),
      routeId: editRouteId || undefined,
      weekday: editTarget.weekday,
    });
    setEditTarget(null);
  };

  return (
    <div className="space-y-5 pb-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[#F3E8D0]">Customers ({enrichedCustomers.length})</h2>
          <p className="text-xs text-[#8E8778]">
            Sequential numbers 001, 002… are never reused · Deleting a customer requires your Private PIN
          </p>
        </div>
        <button
          type="button"
          onClick={onAddCustomer}
          className="min-h-[46px] flex items-center justify-center gap-2 rounded-xl bg-[#D4A83A] px-5 text-sm font-bold text-[#0C0C0E] hover:bg-[#E7BE58] whitespace-nowrap"
        >
          <Plus className="h-4 w-4" strokeWidth={2.5} />
          Add Customer
        </button>
      </div>

      {/* Search + Filters */}
      <div className="space-y-3 rounded-2xl bg-[#141418] border border-white/8 p-4">
        <div className="relative">
          <Search className="h-4 w-4 text-[#8E8778] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by customer no. (001), name, mobile, or place..."
            className="w-full min-h-[46px] rounded-xl bg-[#1C1C22] border border-white/10 pl-10 pr-4 text-sm text-[#F3E8D0] placeholder:text-[#8E8778] focus:border-[#D4A83A] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Type Filters */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0C0C0E] border border-white/8 overflow-x-auto">
            {(['ALL', 'DAILY', 'WEEKLY', 'MONTHLY'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                  typeFilter === t
                    ? 'bg-[#D4A83A] text-[#0C0C0E]'
                    : 'text-[#C8BFA8] hover:text-[#F3E8D0]'
                }`}
              >
                {t === 'ALL' ? 'All Types' : t.charAt(0) + t.slice(1).toLowerCase()}
              </button>
            ))}
          </div>

          {/* Status Filters */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0C0C0E] border border-white/8 overflow-x-auto">
            {(['ALL', 'ACTIVE', 'OVERDUE', 'COMPLETED', 'INACTIVE'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                  statusFilter === st
                    ? 'bg-[#1C1C22] text-[#D4A83A] border border-[#D4A83A]/35'
                    : 'text-[#8E8778] hover:text-[#F3E8D0]'
                }`}
              >
                {st === 'ALL' ? 'All Status' : st.charAt(0) + st.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Customer List */}
      <div className="rounded-2xl bg-[#141418] border border-white/8 overflow-hidden">
        {enrichedCustomers.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm text-[#C8BFA8]">No customers match your current filter.</p>
          </div>
        ) : (
          <div className="divide-y divide-white/8">
            {enrichedCustomers.map(({ customer, loan, summary }) => {
              const statusColor =
                summary?.status === 'COMPLETED'
                  ? 'text-emerald-400'
                  : summary?.status === 'OVERDUE'
                  ? 'text-red-400'
                  : summary?.status === 'INACTIVE'
                  ? 'text-[#8E8778]'
                  : 'text-[#D4A83A]';

              const routeName = loan?.routeId ? routeMap.get(loan.routeId)?.name : undefined;

              return (
                <div
                  key={customer.id}
                  onClick={() => onOpenLedger(customer.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenLedger(customer.id);
                    }
                  }}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 hover:bg-white/[0.03] cursor-pointer transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono-num text-sm font-bold text-[#D4A83A]">
                        #{customer.customerNo}
                      </span>
                      <span className="text-base font-semibold text-[#F3E8D0] truncate">
                        {customer.name}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#8E8778]">
                      {customer.mobile}
                      {customer.place ? ` · ${customer.place}` : ''}
                      {loan ? ` · ${loan.collectionType}` : ''}
                      {loan?.weekday ? ` (${WEEKDAY_LABELS[loan.weekday].short})` : ''}
                      {routeName ? ` · ${routeName}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4">
                    {summary && (
                      <div className="text-left sm:text-right">
                        <p className="text-xs text-[#8E8778]">
                          Balance <span className={`font-semibold ${statusColor}`}>· {summary.status}</span>
                        </p>
                        <p className="font-mono-num text-base font-bold text-[#F3E8D0]">
                          {formatRupees(summary.outstandingBalance)}
                          <span className="text-xs font-normal text-[#8E8778]">
                            {' '}
                            / {formatRupees(summary.loan.repaymentAmount)}
                          </span>
                        </p>
                      </div>
                    )}

                    <div
                      className="flex items-center gap-1.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        aria-label={`Open ledger for ${customer.name}`}
                        onClick={() => onOpenLedger(customer.id)}
                        className="flex h-10 items-center gap-1.5 rounded-xl bg-[#1C1C22] border border-[#D4A83A]/30 px-3 text-xs font-semibold text-[#D4A83A] hover:bg-[#D4A83A]/10"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        Ledger
                      </button>
                      <button
                        type="button"
                        aria-label={`Edit ${customer.name}`}
                        onClick={() => openEditModal(customer)}
                        className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1C1C22] text-[#C8BFA8] hover:text-[#F3E8D0]"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={customer.isInactive ? 'Reactivate customer' : 'Mark inactive'}
                        onClick={() =>
                          setInactivateTarget({
                            customer,
                            makeInactive: !customer.isInactive,
                          })
                        }
                        className={`flex h-10 w-10 items-center justify-center rounded-xl bg-[#1C1C22] ${
                          customer.isInactive
                            ? 'text-emerald-400 hover:bg-emerald-500/15'
                            : 'text-[#8E8778] hover:text-amber-400'
                        }`}
                      >
                        <Power className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${customer.name} with Private PIN`}
                        onClick={() => {
                          setDeleteTarget(customer);
                          setDeletePin('');
                          setDeletePinError('');
                        }}
                        className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1C1C22] text-[#8E8778] hover:bg-red-500/15 hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Edit Customer Profile Modal */}
      {editTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-3xl bg-[#141418] border border-[#D4A83A]/25 p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-mono-num text-xs font-bold text-[#D4A83A]">
                  Account #{editTarget.customerNo} (Immutable)
                </p>
                <h3 className="text-lg font-bold text-[#F3E8D0]">Edit Customer Details</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#8E8778] hover:bg-white/5"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs text-[#C8BFA8] mb-1">Name *</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-[#1C1C22] border border-white/10 px-3.5 text-sm text-[#F3E8D0]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#C8BFA8] mb-1">Mobile *</label>
                <input
                  type="tel"
                  required
                  value={editMobile}
                  onChange={(e) => setEditMobile(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-[#1C1C22] border border-white/10 px-3.5 text-sm font-mono-num text-[#F3E8D0]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#C8BFA8] mb-1">Address / Work / Place</label>
                <input
                  type="text"
                  value={editPlace}
                  onChange={(e) => setEditPlace(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-[#1C1C22] border border-white/10 px-3.5 text-sm text-[#F3E8D0]"
                />
              </div>
              {editTarget.weekday && (
                <div>
                  <label className="block text-xs text-[#C8BFA8] mb-1">Weekly Route</label>
                  <select
                    value={editRouteId}
                    onChange={(e) => setEditRouteId(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-[#1C1C22] border border-white/10 px-3.5 text-sm text-[#F3E8D0]"
                  >
                    <option value="">Unassigned</option>
                    {state.routes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs text-[#C8BFA8] mb-1">Notes</label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-[#1C1C22] border border-white/10 px-3.5 text-sm text-[#F3E8D0]"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="min-h-[44px] rounded-xl bg-[#1C1C22] px-4 text-sm text-[#C8BFA8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] rounded-xl bg-[#D4A83A] px-5 text-sm font-bold text-[#0C0C0E]"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Dialog for Inactivating / Reactivating */}
      <ConfirmDialog
        open={Boolean(inactivateTarget)}
        tone={inactivateTarget?.makeInactive ? 'danger' : 'gold'}
        title={
          inactivateTarget?.makeInactive
            ? `Mark #${inactivateTarget.customer.customerNo} Inactive?`
            : `Reactivate #${inactivateTarget?.customer.customerNo}?`
        }
        message={
          inactivateTarget?.makeInactive
            ? `Mark ${inactivateTarget.customer.name} as Inactive?\n\nTheir account number #${inactivateTarget.customer.customerNo} will NEVER be reused and all financial history will remain permanently preserved in the ledger and reports.`
            : `Reactivate ${inactivateTarget?.customer.name} so they appear in active collection schedules again?`
        }
        confirmLabel={inactivateTarget?.makeInactive ? 'Mark Inactive' : 'Reactivate'}
        onConfirm={() => {
          if (inactivateTarget) {
            onToggleInactive(inactivateTarget.customer.id, inactivateTarget.makeInactive);
          }
          setInactivateTarget(null);
        }}
        onCancel={() => setInactivateTarget(null)}
      />

      {/* Delete Customer with Private PIN Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-3xl bg-[#141418] border border-red-500/35 p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-500/15 text-red-400">
                  <Lock className="h-5 w-5" />
                </div>
                <div>
                  <p className="font-mono-num text-xs font-bold text-red-400">
                    Account #{deleteTarget.customerNo}
                  </p>
                  <h3 className="text-lg font-bold text-[#F3E8D0]">Delete Customer</h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDeleteTarget(null);
                  setDeletePin('');
                  setDeletePinError('');
                }}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#8E8778] hover:bg-white/5"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-[#C8BFA8]">
              Permanently delete <strong className="text-[#F3E8D0]">{deleteTarget.name}</strong> (#
              {deleteTarget.customerNo}) and all associated loan schedules and payments? Account
              number #{deleteTarget.customerNo} will never be reused.
            </p>

            {!hasPrivatePin ? (
              <div className="mt-5 space-y-4">
                <div className="rounded-xl bg-amber-500/12 border border-amber-500/30 p-3.5 text-xs text-amber-200">
                  You need to set your Private 4-Digit PIN first before deleting a customer.
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(null)}
                    className="min-h-[44px] rounded-xl bg-[#1C1C22] px-4 text-sm text-[#C8BFA8]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteTarget(null);
                      onSetupPinClick();
                    }}
                    className="min-h-[44px] rounded-xl bg-[#D4A83A] px-5 text-sm font-bold text-[#0C0C0E]"
                  >
                    Set Private PIN Now
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleConfirmDeleteWithPin} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#C8BFA8] mb-1.5">
                    Enter Your Private 4-Digit PIN to Confirm Delete
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    autoFocus
                    required
                    value={deletePin}
                    onChange={(e) => {
                      setDeletePin(e.target.value.replace(/\D/g, '').slice(0, 4));
                      setDeletePinError('');
                    }}
                    placeholder="••••"
                    className="w-full min-h-[50px] rounded-xl bg-[#1C1C22] border border-red-500/35 px-4 text-center font-mono-num text-2xl tracking-[0.6em] text-[#F3E8D0] focus:border-red-400 focus:outline-none"
                  />
                </div>

                {deletePinError && (
                  <p className="text-xs font-medium text-red-400">{deletePinError}</p>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteTarget(null);
                      setDeletePin('');
                      setDeletePinError('');
                    }}
                    className="min-h-[44px] rounded-xl bg-[#1C1C22] px-4 text-sm text-[#C8BFA8]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={deletePinBusy || deletePin.length !== 4}
                    className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-red-600 px-5 text-sm font-bold text-white hover:bg-red-500 disabled:opacity-40"
                  >
                    <Trash2 className="h-4 w-4" />
                    {deletePinBusy ? 'Verifying PIN...' : 'Confirm Delete'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
