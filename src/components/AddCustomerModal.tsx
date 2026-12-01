import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  Plus,
  X,
} from 'lucide-react';
import type { CollectionType, RouteArea, Weekday } from '../types/ledger';
import {
  formatCustomerNo,
  formatDisplayDate,
  formatLongDate,
  formatRupees,
  generateSchedule,
  getISOWeekday,
  getTodayISO,
  WEEKDAY_LABELS,
} from '../engine/calculations';

interface AddCustomerModalProps {
  open: boolean;
  nextCustomerSeq: number;
  routes: RouteArea[];
  onClose: () => void;
  onQuickAddRoute: (name: string, area: string) => RouteArea;
  onSave: (data: {
    name: string;
    mobile: string;
    place: string;
    notes: string;
    repaymentAmount: number;
    upfrontDeduction: number;
    collectionType: CollectionType;
    installmentAmount: number;
    startDate: string;
    weekday?: Weekday;
    routeId?: string;
  }) => void;
}

export const AddCustomerModal: React.FC<AddCustomerModalProps> = ({
  open,
  nextCustomerSeq,
  routes,
  onClose,
  onQuickAddRoute,
  onSave,
}) => {
  const todayStr = getTodayISO();
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [place, setPlace] = useState('');
  const [notes, setNotes] = useState('');

  const [collectionType, setCollectionType] = useState<CollectionType>('DAILY');
  const [repaymentStr, setRepaymentStr] = useState('10000');
  const [deductionStr, setDeductionStr] = useState('1000');
  const [installmentStr, setInstallmentStr] = useState('100');
  const [startDate, setStartDate] = useState(todayStr);
  const [weekday, setWeekday] = useState<Weekday>(getISOWeekday(todayStr));
  const [routeId, setRouteId] = useState<string>(routes[0]?.id || '');

  const [addingRoute, setAddingRoute] = useState(false);
  const [newRouteName, setNewRouteName] = useState('');
  const [newRouteArea, setNewRouteArea] = useState('');
  const [error, setError] = useState('');

  const previewResult = useMemo(() => {
    const rep = Number(repaymentStr);
    const inst = Number(installmentStr);
    if (!Number.isInteger(rep) || rep <= 0 || !Number.isInteger(inst) || inst <= 0) {
      return { preview: null, err: 'Enter whole rupee integers for Repayment and Installment.' };
    }
    if (inst > rep) {
      return { preview: null, err: 'Installment amount cannot exceed total repayment amount.' };
    }
    try {
      const preview = generateSchedule({
        repaymentAmount: rep,
        collectionType,
        installmentAmount: inst,
        startDate,
        weekday: collectionType === 'WEEKLY' ? weekday : undefined,
      });
      return { preview, err: null };
    } catch (e) {
      return { preview: null, err: e instanceof Error ? e.message : 'Invalid schedule' };
    }
  }, [repaymentStr, installmentStr, collectionType, startDate, weekday]);

  if (!open) return null;

  const resetAndClose = () => {
    setStep(1);
    setError('');
    onClose();
  };

  const handleStep1Next = () => {
    setError('');
    const rep = Number(repaymentStr);
    const ded = Number(deductionStr || '0');
    if (!name.trim()) {
      setError('Customer name is required.');
      return;
    }
    if (!mobile.trim()) {
      setError('Mobile number is required.');
      return;
    }
    if (!Number.isInteger(rep) || rep <= 0) {
      setError('Repayment amount must be a positive whole rupee integer.');
      return;
    }
    if (!Number.isInteger(ded) || ded < 0) {
      setError('Upfront deduction must be 0 or a positive integer.');
      return;
    }
    setStep(2);
  };

  const handleSelectType = (nextType: CollectionType) => {
    setCollectionType(nextType);
    if (nextType === 'DAILY' && (installmentStr === '700' || installmentStr === '3000')) {
      setInstallmentStr('100');
    } else if (nextType === 'WEEKLY' && (installmentStr === '100' || installmentStr === '3000')) {
      setInstallmentStr('700');
    } else if (nextType === 'MONTHLY' && (installmentStr === '100' || installmentStr === '700')) {
      setInstallmentStr('3000');
    }
  };

  const handleQuickRouteSubmit = () => {
    if (!newRouteName.trim()) return;
    const created = onQuickAddRoute(newRouteName.trim(), newRouteArea.trim());
    setRouteId(created.id);
    setNewRouteName('');
    setNewRouteArea('');
    setAddingRoute(false);
  };

  const handleFinalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const rep = Number(repaymentStr);
    const ded = Number(deductionStr || '0');
    const inst = Number(installmentStr);
    if (!previewResult.preview) {
      setError(previewResult.err || 'Please verify loan schedule.');
      return;
    }

    onSave({
      name: name.trim(),
      mobile: mobile.trim(),
      place: place.trim(),
      notes: notes.trim(),
      repaymentAmount: rep,
      upfrontDeduction: ded,
      collectionType,
      installmentAmount: inst,
      startDate,
      weekday: collectionType === 'WEEKLY' ? weekday : undefined,
      routeId: collectionType === 'WEEKLY' ? routeId || undefined : undefined,
    });

    setName('');
    setMobile('');
    setPlace('');
    setNotes('');
    setStep(1);
    onClose();
  };

  const stepTitle =
    step === 1
      ? 'Add New Customer'
      : step === 2
      ? 'Collection Type'
      : collectionType === 'DAILY'
      ? 'Daily Collection Setup'
      : collectionType === 'WEEKLY'
      ? 'Weekly Collection Setup'
      : 'Monthly Collection Setup';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#121216] border border-[#D4A83A]/30 shadow-2xl">
        {/* Top App Bar (Screens 4-8) */}
        <div className="sticky top-0 z-10 flex items-center justify-between bg-[#121216]/95 backdrop-blur-md px-5 py-4 border-b border-white/8">
          <div className="flex items-center gap-3">
            {step > 1 && (
              <button
                type="button"
                onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
                aria-label="Previous step"
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1A1A20] text-[#F0CB6B]"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            )}
            <div>
              <p className="font-mono-num text-xs font-semibold text-[#D4A83A]">
                A/C No: {formatCustomerNo(nextCustomerSeq)} · Step {step} of 3
              </p>
              <h2 className="text-lg font-bold text-[#F3E8D0]">{stepTitle}</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Close"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#8E8778] hover:bg-white/5 hover:text-[#F3E8D0]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* STEP 1: Screen 4 — Basic Details + Loan Details */}
        {step === 1 && (
          <div className="p-5 sm:p-6 space-y-5">
            <div className="space-y-3.5">
              <h3 className="text-sm font-bold text-[#F0CB6B]">Customer Details</h3>
              <div>
                <label className="block text-xs text-[#C8BFA8] mb-1">Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Ramesh"
                  className="w-full min-h-[48px] rounded-xl bg-[#1A1A20] border border-[#D4A83A]/20 px-4 text-base text-[#F3E8D0] placeholder:text-[#8E8778] focus:border-[#F0CB6B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-[#C8BFA8] mb-1">Mobile Number *</label>
                <input
                  type="tel"
                  required
                  inputMode="numeric"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="e.g. 98765 43210"
                  className="w-full min-h-[48px] rounded-xl bg-[#1A1A20] border border-[#D4A83A]/20 px-4 text-base font-mono-num text-[#F3E8D0] placeholder:text-[#8E8778] focus:border-[#F0CB6B] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs text-[#C8BFA8] mb-1">Place / Address</label>
                  <input
                    type="text"
                    value={place}
                    onChange={(e) => setPlace(e.target.value)}
                    placeholder="e.g. Trichy - Cantonment"
                    className="w-full min-h-[48px] rounded-xl bg-[#1A1A20] border border-white/10 px-4 text-sm text-[#F3E8D0] placeholder:text-[#8E8778] focus:border-[#F0CB6B] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#C8BFA8] mb-1">Notes</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Guarantor / shop note"
                    className="w-full min-h-[48px] rounded-xl bg-[#1A1A20] border border-white/10 px-4 text-sm text-[#F3E8D0] placeholder:text-[#8E8778] focus:border-[#F0CB6B] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-3.5 pt-4 border-t border-white/8">
              <h3 className="text-sm font-bold text-[#F0CB6B]">Loan Details</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs text-[#C8BFA8] mb-1">Loan Amount (Repayable) *</label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={repaymentStr}
                    onChange={(e) => setRepaymentStr(e.target.value)}
                    className="w-full min-h-[48px] rounded-xl bg-[#1A1A20] border border-[#D4A83A]/25 px-4 text-lg font-mono-num font-bold text-[#F3E8D0] focus:border-[#F0CB6B] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#C8BFA8] mb-1">Upfront Deduction *</label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={deductionStr}
                    onChange={(e) => setDeductionStr(e.target.value)}
                    className="w-full min-h-[48px] rounded-xl bg-[#1A1A20] border border-white/10 px-4 text-lg font-mono-num font-bold text-[#F3E8D0] focus:border-[#F0CB6B] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {error && (
              <div className="rounded-xl bg-red-500/12 border border-red-500/35 px-4 py-3 text-sm text-red-300">
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={handleStep1Next}
              className="w-full min-h-[52px] rounded-xl btn-gold-metallic text-base font-bold"
            >
              Next →
            </button>
          </div>
        )}

        {/* STEP 2: Screen 5 — Select Collection Type Radio Cards */}
        {step === 2 && (
          <div className="p-5 sm:p-6 space-y-4">
            {(
              [
                {
                  id: 'DAILY' as const,
                  title: 'Daily Collection',
                  subtitle: 'தினசரி வசூல் · Every day for N days',
                  icon: Calendar,
                },
                {
                  id: 'WEEKLY' as const,
                  title: 'Weekly Collection',
                  subtitle: 'வாராந்திர வசூல் · Once a week — e.g., ₹700',
                  icon: CalendarRange,
                },
                {
                  id: 'MONTHLY' as const,
                  title: 'Monthly Collection',
                  subtitle: 'மாதாந்திர வசூல் · Once a month — e.g., ₹3,000',
                  icon: CalendarDays,
                },
              ]
            ).map((opt) => {
              const Icon = opt.icon;
              const selected = collectionType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectType(opt.id)}
                  className={`w-full rounded-2xl p-4 flex items-center justify-between gap-4 text-left border transition-all ${
                    selected
                      ? 'bg-[#D4A83A]/12 border-[#F0CB6B] shadow-[0_0_24px_rgba(212,168,58,0.16)]'
                      : 'bg-[#1A1A20] border-white/10 hover:border-[#D4A83A]/40'
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <div
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${
                        selected ? 'bg-[#D4A83A]/20 text-[#F0CB6B]' : 'bg-[#121216] text-[#C8BFA8]'
                      }`}
                    >
                      <Icon className="h-6 w-6" />
                    </div>
                    <div>
                      <p className="text-base font-bold text-[#F3E8D0]">{opt.title}</p>
                      <p className="text-xs text-[#8E8778] mt-0.5">{opt.subtitle}</p>
                    </div>
                  </div>
                  <div
                    className={`h-6 w-6 rounded-full border-2 flex items-center justify-center shrink-0 ${
                      selected ? 'border-[#F0CB6B] bg-[#F0CB6B]' : 'border-[#8E8778]'
                    }`}
                  >
                    {selected && <div className="h-2.5 w-2.5 rounded-full bg-[#070709]" />}
                  </div>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setStep(3)}
              className="mt-2 w-full min-h-[52px] rounded-xl btn-gold-metallic text-base font-bold"
            >
              Next →
            </button>
          </div>
        )}

        {/* STEP 3: Screens 6 / 7 / 8 — Daily / Weekly / Monthly Setup with Auto Dates */}
        {step === 3 && (
          <form onSubmit={handleFinalSubmit} className="p-5 sm:p-6 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#8E8778] mb-1">Loan Amount (Repayable)</label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={repaymentStr}
                  onChange={(e) => setRepaymentStr(e.target.value)}
                  className="w-full min-h-[46px] rounded-xl bg-[#1A1A20] border border-white/10 px-3.5 text-base font-mono-num font-bold text-[#F3E8D0]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#8E8778] mb-1">Upfront Deduction</label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={deductionStr}
                  onChange={(e) => setDeductionStr(e.target.value)}
                  className="w-full min-h-[46px] rounded-xl bg-[#1A1A20] border border-white/10 px-3.5 text-base font-mono-num font-bold text-[#C8BFA8]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#C8BFA8] mb-1">
                  {collectionType === 'DAILY'
                    ? 'Daily Collection Amount *'
                    : collectionType === 'WEEKLY'
                    ? 'Weekly Collection Amount *'
                    : 'Monthly Collection Amount *'}
                </label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  required
                  value={installmentStr}
                  onChange={(e) => setInstallmentStr(e.target.value)}
                  className="w-full min-h-[48px] rounded-xl bg-[#1A1A20] border border-[#D4A83A]/40 px-3.5 text-lg font-mono-num font-bold text-[#F0CB6B] focus:border-[#F0CB6B] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs text-[#8E8778] mb-1">
                  {collectionType === 'DAILY'
                    ? 'Total Days (Auto)'
                    : collectionType === 'WEEKLY'
                    ? 'Total Weeks (Auto)'
                    : 'Total Months (Auto)'}
                </label>
                <div className="min-h-[48px] rounded-xl bg-[#0B0B0E] border border-white/10 px-3.5 flex items-center font-mono-num text-base font-bold text-[#F3E8D0]">
                  {previewResult.preview
                    ? `${previewResult.preview.totalInstallments} ${
                        collectionType === 'DAILY'
                          ? 'Days'
                          : collectionType === 'WEEKLY'
                          ? 'Weeks'
                          : 'Months'
                      }`
                    : '—'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#C8BFA8] mb-1">Start Date *</label>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full min-h-[46px] rounded-xl bg-[#1A1A20] border border-white/10 px-3 text-sm font-mono-num text-[#F3E8D0] focus:border-[#F0CB6B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-[#8E8778] mb-1">End Date (Auto)</label>
                <div className="min-h-[46px] rounded-xl bg-[#0B0B0E] border border-white/10 px-3 flex items-center font-mono-num text-sm font-semibold text-[#F0CB6B]">
                  {previewResult.preview ? formatLongDate(previewResult.preview.endDate) : '—'}
                </div>
              </div>
            </div>

            {/* Weekly Weekday + Route */}
            {collectionType === 'WEEKLY' && (
              <div className="space-y-3 pt-1">
                <div>
                  <label className="block text-xs text-[#C8BFA8] mb-1.5">Collection Weekday</label>
                  <div className="grid grid-cols-7 gap-1">
                    {([1, 2, 3, 4, 5, 6, 7] as Weekday[]).map((wd) => (
                      <button
                        key={wd}
                        type="button"
                        onClick={() => setWeekday(wd)}
                        className={`min-h-[42px] rounded-lg text-xs font-bold transition-colors ${
                          weekday === wd
                            ? 'btn-gold-metallic'
                            : 'bg-[#1A1A20] text-[#C8BFA8] border border-white/8'
                        }`}
                      >
                        {WEEKDAY_LABELS[wd].short}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs text-[#C8BFA8]">Route / Area</label>
                    <button
                      type="button"
                      onClick={() => setAddingRoute((v) => !v)}
                      className="text-xs font-semibold text-[#F0CB6B] inline-flex items-center gap-1"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Area
                    </button>
                  </div>
                  {addingRoute ? (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newRouteName}
                        onChange={(e) => setNewRouteName(e.target.value)}
                        placeholder="Area name"
                        className="flex-1 min-h-[42px] rounded-xl bg-[#1A1A20] border border-[#D4A83A]/40 px-3 text-sm text-[#F3E8D0]"
                      />
                      <button
                        type="button"
                        onClick={handleQuickRouteSubmit}
                        className="min-h-[42px] rounded-xl btn-gold-metallic px-4 text-xs font-bold"
                      >
                        Save
                      </button>
                    </div>
                  ) : (
                    <select
                      value={routeId}
                      onChange={(e) => setRouteId(e.target.value)}
                      className="w-full min-h-[46px] rounded-xl bg-[#1A1A20] border border-white/10 px-3.5 text-sm text-[#F3E8D0]"
                    >
                      <option value="">Unassigned Route</option>
                      {routes.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
            )}

            {/* Signature Green Auto-Calculated Confirmation Box (Screens 6-8) */}
            {previewResult.preview ? (
              <div className="rounded-xl bg-emerald-950/70 border border-emerald-500/35 px-4 py-3 space-y-1.5">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>
                    {collectionType === 'DAILY'
                      ? `Dates calculated automatically (${previewResult.preview.totalInstallments} days).`
                      : collectionType === 'WEEKLY'
                      ? `${previewResult.preview.totalInstallments} ${WEEKDAY_LABELS[weekday].full}s will be created automatically.`
                      : `${previewResult.preview.totalInstallments} monthly dates will be created automatically.`}
                  </span>
                </div>
                <p className="text-xs text-emerald-200/80 font-mono-num pl-6">
                  First: {previewResult.preview.firstDates.slice(0, 3).map(formatDisplayDate).join(' · ')} · Last inst:{' '}
                  {formatRupees(previewResult.preview.lastInstallmentAmount)}
                </p>
              </div>
            ) : (
              <p className="text-xs text-amber-400">{previewResult.err}</p>
            )}

            {error && <p className="text-xs text-red-400">{error}</p>}

            <button
              type="submit"
              disabled={!previewResult.preview}
              className="w-full min-h-[52px] rounded-xl btn-gold-metallic text-base font-bold disabled:opacity-40"
            >
              Save Customer
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
