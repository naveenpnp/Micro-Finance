import React, { useEffect, useState } from 'react';
import { BookOpen, RotateCcw, ShieldAlert, X } from 'lucide-react';
import type { ComputedInstallment, Customer, Loan, Payment } from '../types/ledger';
import { formatDisplayDate, formatRupees, getTodayISO } from '../engine/calculations';
import { ConfirmDialog } from './ConfirmDialog';

interface PaymentSheetModalProps {
  open: boolean;
  customer: Customer | null;
  loan: Loan | null;
  computed: ComputedInstallment | null;
  onClose: () => void;
  onOpenLedger?: (customerId: string) => void;
  onRecordPayment: (input: {
    loanId: string;
    customerId: string;
    installmentId: string;
    serialNo: number;
    amount: number;
    paymentDate: string;
    remark: string;
    replacesPaymentId?: string;
  }) => void;
  onVoidPayment: (paymentId: string, reason: string) => void;
  onRestorePayment: (paymentId: string) => void;
}

export const PaymentSheetModal: React.FC<PaymentSheetModalProps> = ({
  open,
  customer,
  loan,
  computed,
  onClose,
  onOpenLedger,
  onRecordPayment,
  onVoidPayment,
  onRestorePayment,
}) => {
  const [amountStr, setAmountStr] = useState('');
  const [paymentDate, setPaymentDate] = useState(getTodayISO());
  const [remark, setRemark] = useState('');
  const [replacesPaymentId, setReplacesPaymentId] = useState<string | undefined>(undefined);
  const [error, setError] = useState('');

  // Void flow state
  const [voidTarget, setVoidTarget] = useState<Payment | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidAndReplace, setVoidAndReplace] = useState(true);
  const [confirmZeroOrExtra, setConfirmZeroOrExtra] = useState<{
    kind: 'ZERO' | 'EXTRA';
    amount: number;
  } | null>(null);
  const [confirmVoidDialog, setConfirmVoidDialog] = useState(false);

  useEffect(() => {
    if (open && computed) {
      const defaultAmt = computed.pending > 0 ? computed.pending : computed.installment.expectedAmount;
      setAmountStr(String(defaultAmt));
      setPaymentDate(getTodayISO());
      setRemark('');
      setReplacesPaymentId(undefined);
      setVoidTarget(null);
      setVoidReason('');
      setError('');
    }
  }, [open, computed]);

  if (!open || !customer || !loan || !computed) return null;

  const commitPayment = (amount: number) => {
    onRecordPayment({
      loanId: loan.id,
      customerId: customer.id,
      installmentId: computed.installment.id,
      serialNo: computed.installment.serialNo,
      amount,
      paymentDate,
      remark,
      replacesPaymentId,
    });
    setConfirmZeroOrExtra(null);
    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const parsed = Number(amountStr);
    if (!Number.isInteger(parsed) || parsed < 0) {
      setError('Received amount must be a whole rupee integer (0 or more).');
      return;
    }

    if (parsed === 0) {
      setConfirmZeroOrExtra({ kind: 'ZERO', amount: 0 });
      return;
    }

    if (computed.received + parsed > computed.installment.expectedAmount) {
      setConfirmZeroOrExtra({ kind: 'EXTRA', amount: parsed });
      return;
    }

    commitPayment(parsed);
  };

  const handleConfirmVoid = () => {
    if (!voidTarget) return;
    const reasonTrim = voidReason.trim();
    if (!reasonTrim) {
      setError('A reason is required before voiding a payment.');
      setConfirmVoidDialog(false);
      return;
    }
    onVoidPayment(voidTarget.id, reasonTrim);
    setConfirmVoidDialog(false);
    if (voidAndReplace) {
      setReplacesPaymentId(voidTarget.id);
      setAmountStr(String(computed.installment.expectedAmount));
      setPaymentDate(voidTarget.paymentDate);
      setRemark(`Replacement for voided ₹${voidTarget.amount}`);
    }
    setVoidTarget(null);
    setVoidReason('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#141418] border border-[#D4A83A]/25 shadow-2xl">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between bg-[#141418]/95 backdrop-blur-md px-6 py-4 border-b border-white/8">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-mono-num text-xs font-bold text-[#D4A83A]">
                #{customer.customerNo}
              </span>
              <span className="text-xs text-[#8E8778]">
                · நாள் #{computed.installment.serialNo} · {formatDisplayDate(computed.installment.dueDate)}
              </span>
            </div>
            <h2 className="text-lg font-bold text-[#F3E8D0] truncate">{customer.name}</h2>
          </div>
          <div className="flex items-center gap-1">
            {onOpenLedger && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenLedger(customer.id);
                }}
                className="flex h-10 items-center gap-1.5 rounded-xl bg-[#1C1C22] border border-[#D4A83A]/30 px-3 text-xs font-semibold text-[#D4A83A] hover:bg-[#D4A83A]/10"
              >
                <BookOpen className="h-4 w-4" />
                Ledger
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-[#8E8778] hover:bg-white/5 hover:text-[#F3E8D0]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-6">
          {/* Installment Summary Strip */}
          <div className="grid grid-cols-3 gap-3 rounded-2xl bg-[#0C0C0E] border border-white/8 p-4 text-center">
            <div>
              <p className="text-xs text-[#8E8778]">Expected</p>
              <p className="mt-1 font-mono-num text-base font-bold text-[#F3E8D0]">
                {formatRupees(computed.installment.expectedAmount)}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#8E8778]">Received (வரவு)</p>
              <p className="mt-1 font-mono-num text-base font-bold text-emerald-400">
                {formatRupees(computed.received)}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#8E8778]">Pending (பாக்கி)</p>
              <p className="mt-1 font-mono-num text-base font-bold text-amber-400">
                {formatRupees(computed.pending)}
              </p>
            </div>
          </div>

          {replacesPaymentId && (
            <div className="rounded-xl bg-[#D4A83A]/12 border border-[#D4A83A]/35 px-4 py-3 text-xs text-[#F3E8D0]">
              Entering replacement payment linked to voided entry ({replacesPaymentId.slice(0, 8)}…).
            </div>
          )}

          {/* Append-only New Payment Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm text-[#C8BFA8] mb-1.5">
                  Received Amount (₹) *
                </label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  required
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  className="w-full min-h-[50px] rounded-xl bg-[#1C1C22] border border-[#D4A83A]/40 px-4 text-xl font-mono-num font-bold text-[#D4A83A] focus:border-[#D4A83A] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm text-[#C8BFA8] mb-1.5">Payment Date</label>
                <input
                  type="date"
                  required
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="w-full min-h-[50px] rounded-xl bg-[#1C1C22] border border-white/10 px-4 text-base font-mono-num text-[#F3E8D0] focus:border-[#D4A83A] focus:outline-none"
                />
              </div>
            </div>

            {/* Quick preset buttons */}
            <div className="flex flex-wrap gap-2">
              {computed.pending > 0 && (
                <button
                  type="button"
                  onClick={() => setAmountStr(String(computed.pending))}
                  className="min-h-[38px] rounded-lg bg-[#1C1C22] border border-white/10 px-3 text-xs font-mono-num text-[#F3E8D0] hover:border-[#D4A83A]/50"
                >
                  Full Pending ({formatRupees(computed.pending)})
                </button>
              )}
              {computed.installment.expectedAmount >= 2 && (
                <button
                  type="button"
                  onClick={() => setAmountStr(String(Math.floor(computed.installment.expectedAmount / 2)))}
                  className="min-h-[38px] rounded-lg bg-[#1C1C22] border border-white/10 px-3 text-xs font-mono-num text-[#C8BFA8] hover:border-[#D4A83A]/50"
                >
                  Half ({formatRupees(Math.floor(computed.installment.expectedAmount / 2))})
                </button>
              )}
              <button
                type="button"
                onClick={() => setAmountStr('0')}
                className="min-h-[38px] rounded-lg bg-[#1C1C22] border border-white/10 px-3 text-xs font-mono-num text-[#8E8778] hover:border-red-400/50"
              >
                ₹0 (Not Paid)
              </button>
            </div>

            <div>
              <label className="block text-sm text-[#C8BFA8] mb-1.5">Remark (optional)</label>
              <input
                type="text"
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                placeholder="e.g. Cash collected at shop, partial payment"
                className="w-full min-h-[46px] rounded-xl bg-[#1C1C22] border border-white/10 px-4 text-base text-[#F3E8D0] placeholder:text-[#8E8778] focus:border-[#D4A83A] focus:outline-none"
              />
            </div>

            {error && (
              <p className="text-sm text-red-400 font-medium">{error}</p>
            )}

            <button
              type="submit"
              className="w-full min-h-[52px] rounded-xl bg-[#D4A83A] text-[#0C0C0E] text-base font-bold hover:bg-[#E7BE58] active:scale-[0.99] transition-all"
            >
              {replacesPaymentId ? 'Save Replacement Payment' : 'Record Payment (வரவு பதிவு)'}
            </button>
          </form>

          {/* Existing Payments on this Installment (Append-only with Void + Audit) */}
          {(computed.activePayments.length > 0 || computed.voidedPayments.length > 0) && (
            <div className="pt-4 border-t border-white/8 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#F3E8D0]">
                  Payment History for Day #{computed.installment.serialNo}
                </h3>
                <span className="text-xs text-[#8E8778]">Append-only ledger</span>
              </div>

              <div className="space-y-2.5">
                {computed.activePayments.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-xl bg-[#0C0C0E] border border-white/8 p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-mono-num text-sm font-bold text-emerald-400">
                        {formatRupees(p.amount)}{' '}
                        <span className="text-xs font-normal text-[#8E8778]">
                          · {formatDisplayDate(p.paymentDate)}
                        </span>
                      </p>
                      {p.remark && <p className="text-xs text-[#C8BFA8] mt-0.5">{p.remark}</p>}
                      {p.replacesPaymentId && (
                        <p className="text-[11px] text-[#D4A83A] mt-0.5">
                          Replaces voided #{p.replacesPaymentId.slice(0, 8)}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setVoidTarget(p);
                        setVoidReason('');
                        setError('');
                      }}
                      className="min-h-[38px] rounded-lg border border-red-500/35 bg-red-500/10 px-3 text-xs font-semibold text-red-400 hover:bg-red-500/20 whitespace-nowrap"
                    >
                      Void / Correct
                    </button>
                  </div>
                ))}

                {/* Void Reason Drawer */}
                {voidTarget && (
                  <div className="rounded-xl bg-red-500/10 border border-red-500/35 p-4 space-y-3">
                    <div className="flex items-center gap-2 text-sm font-semibold text-red-300">
                      <ShieldAlert className="h-4 w-4" />
                      Void Payment of {formatRupees(voidTarget.amount)}
                    </div>
                    <p className="text-xs text-[#C8BFA8]">
                      Payments are never deleted. Voiding keeps the original record in the audit trail and excludes it from the balance.
                    </p>
                    <input
                      type="text"
                      value={voidReason}
                      onChange={(e) => setVoidReason(e.target.value)}
                      placeholder="Required reason (e.g. Wrong amount entered)"
                      className="w-full min-h-[44px] rounded-xl bg-[#0C0C0E] border border-red-500/40 px-3.5 text-sm text-[#F3E8D0] placeholder:text-[#8E8778] focus:outline-none"
                    />
                    <label className="flex items-center gap-2 text-xs text-[#C8BFA8] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={voidAndReplace}
                        onChange={(e) => setVoidAndReplace(e.target.checked)}
                        className="h-4 w-4 accent-[#D4A83A]"
                      />
                      Enter a linked replacement payment immediately after voiding
                    </label>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setVoidTarget(null)}
                        className="min-h-[40px] rounded-lg bg-[#1C1C22] px-3.5 text-xs font-semibold text-[#C8BFA8]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={!voidReason.trim()}
                        onClick={() => setConfirmVoidDialog(true)}
                        className="min-h-[40px] rounded-lg bg-red-600 px-4 text-xs font-bold text-white disabled:opacity-40"
                      >
                        Void Payment
                      </button>
                    </div>
                  </div>
                )}

                {computed.voidedPayments.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-xl bg-[#0C0C0E]/60 border border-white/6 p-3.5 flex items-center justify-between gap-3 opacity-80"
                  >
                    <div className="min-w-0">
                      <p className="font-mono-num text-sm line-through text-red-400">
                        {formatRupees(p.amount)}{' '}
                        <span className="no-underline text-xs text-[#8E8778]">
                          · VOIDED · {formatDisplayDate(p.paymentDate)}
                        </span>
                      </p>
                      <p className="text-xs text-[#8E8778] mt-0.5">Reason: {p.voidReason}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRestorePayment(p.id)}
                      className="min-h-[36px] flex items-center gap-1 rounded-lg border border-white/10 bg-[#1C1C22] px-2.5 text-xs text-[#C8BFA8] hover:text-[#F3E8D0] whitespace-nowrap"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Restore
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Confirmation for Zero or Extra Payment */}
      <ConfirmDialog
        open={Boolean(confirmZeroOrExtra)}
        title={
          confirmZeroOrExtra?.kind === 'ZERO'
            ? 'Confirm ₹0 Entry'
            : 'Confirm Extra Payment'
        }
        message={
          confirmZeroOrExtra?.kind === 'ZERO'
            ? `Record a ₹0 visit remark for #${customer.customerNo} ${customer.name}? This will not reduce the outstanding balance.`
            : `Total received for Day #${computed.installment.serialNo} will be ${formatRupees(
                computed.received + (confirmZeroOrExtra?.amount ?? 0)
              )}, which is more than expected ${formatRupees(
                computed.installment.expectedAmount
              )}. The extra amount will reduce the overall loan balance. Continue?`
        }
        confirmLabel="Confirm & Save"
        onConfirm={() => {
          if (confirmZeroOrExtra) commitPayment(confirmZeroOrExtra.amount);
        }}
        onCancel={() => setConfirmZeroOrExtra(null)}
      />

      {/* Confirmation before Voiding */}
      <ConfirmDialog
        open={confirmVoidDialog}
        tone="danger"
        title="Confirm Payment Void"
        message={`Void payment of ${
          voidTarget ? formatRupees(voidTarget.amount) : ''
        }?\n\nReason: "${voidReason.trim()}"\n\nThis action is logged permanently in the audit trail.`}
        confirmLabel="Yes, Void Payment"
        onConfirm={handleConfirmVoid}
        onCancel={() => setConfirmVoidDialog(false)}
      />
    </div>
  );
};
