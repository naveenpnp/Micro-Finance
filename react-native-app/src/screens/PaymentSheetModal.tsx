import React, { useEffect, useState } from 'react';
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
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { formatDisplayDate, formatRupees, getTodayISO } from '../engine/calculations';
import { COLORS } from '../theme';
import type { ComputedInstallment, Customer, Loan } from '../types/ledger';

interface PaymentSheetModalProps {
  context: {
    customer: Customer;
    loan: Loan;
    computed: ComputedInstallment;
  } | null;
  onClose: () => void;
  onRecordPayment: (payload: {
    loanId: string;
    customerId: string;
    installmentId: string;
    installmentSerialNo: number;
    amount: number;
    paymentDate: string;
    remark: string;
    replacesPaymentId?: string;
  }) => void;
  onVoidPayment: (paymentId: string, reason: string) => void;
  onRestorePayment: (paymentId: string) => void;
}

export const PaymentSheetModal: React.FC<PaymentSheetModalProps> = ({
  context,
  onClose,
  onRecordPayment,
  onVoidPayment,
  onRestorePayment,
}) => {
  const [amountText, setAmountText] = useState('');
  const [paymentDate, setPaymentDate] = useState(getTodayISO());
  const [remark, setRemark] = useState('');

  const [voidingPaymentId, setVoidingPaymentId] = useState<string | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [replaceAfterVoidId, setReplaceAfterVoidId] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!context) return;
    const suggested =
      context.computed.pendingAmount > 0
        ? context.computed.pendingAmount
        : context.computed.installment.expectedAmount;
    setAmountText(String(suggested));
    setPaymentDate(getTodayISO());
    setRemark('');
    setVoidingPaymentId(null);
    setVoidReason('');
    setReplaceAfterVoidId(undefined);
  }, [context]);

  if (!context) return null;

  const { customer, loan, computed } = context;
  const parsedAmount = parseInt(amountText.replace(/\D/g, ''), 10);
  const validAmount = Number.isSafeInteger(parsedAmount) && parsedAmount >= 0 ? parsedAmount : -1;

  const submitFinal = () => {
    if (validAmount < 0) {
      Alert.alert('Invalid Amount', 'Enter a whole number in rupees (0 or greater).');
      return;
    }
    onRecordPayment({
      loanId: loan.id,
      customerId: customer.id,
      installmentId: computed.installment.id,
      installmentSerialNo: computed.installment.serialNo,
      amount: validAmount,
      paymentDate,
      remark,
      replacesPaymentId: replaceAfterVoidId,
    });
    onClose();
  };

  const handleSavePress = () => {
    if (validAmount < 0) {
      Alert.alert('Invalid Amount', 'Enter a valid whole number in rupees.');
      return;
    }
    const expected = computed.pendingAmount > 0 ? computed.pendingAmount : computed.installment.expectedAmount;
    if (validAmount === 0) {
      Alert.alert(
        'Confirm ₹0 Entry',
        'Record a ₹0 payment entry with remark for this installment?',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Record ₹0', onPress: submitFinal },
        ]
      );
      return;
    }
    if (validAmount > expected) {
      Alert.alert(
        'Extra Payment Confirmation',
        `Received amount (${formatRupees(validAmount)}) is greater than expected (${formatRupees(expected)}). Continue?`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Yes, Record Extra', onPress: submitFinal },
        ]
      );
      return;
    }
    submitFinal();
  };

  const handleConfirmVoid = (paymentId: string) => {
    if (!voidReason.trim()) {
      Alert.alert('Reason Required', 'Please enter a reason to void this payment (append-only audit rule).');
      return;
    }
    onVoidPayment(paymentId, voidReason.trim());
    setReplaceAfterVoidId(paymentId);
    setVoidingPaymentId(null);
    setVoidReason('');
  };

  return (
    <Modal visible={!!context} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe}>
        <View style={styles.topBar}>
          <Pressable style={styles.backBtn} onPress={onClose}>
            <Ionicons name="arrow-back" size={20} color={COLORS.goldLight} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.topTitle}>Record / Edit Collection</Text>
            <Text style={styles.topSub}>
              #{customer.customerNoFormatted} {customer.name} • Entry #{computed.installment.serialNo}
            </Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {replaceAfterVoidId && (
            <View style={styles.replaceBanner}>
              <Ionicons name="link-outline" size={18} color={COLORS.goldLight} />
              <Text style={styles.replaceBannerText}>
                Previous entry voided. Enter the corrected payment amount below to link it cleanly.
              </Text>
            </View>
          )}

          {/* Form matching Screen 13 */}
          <View style={styles.formCard}>
            <Text style={styles.label}>Entry No.</Text>
            <View style={styles.readOnlyBox}>
              <Text style={styles.readOnlyText}>
                #{computed.installment.serialNo} (Due: {formatDisplayDate(computed.installment.dueDate)})
              </Text>
            </View>

            <Text style={styles.label}>Payment Date (YYYY-MM-DD)</Text>
            <TextInput
              style={styles.input}
              value={paymentDate}
              onChangeText={setPaymentDate}
            />

            <Text style={styles.label}>Amount Collected (₹)</Text>
            <TextInput
              style={styles.amountInput}
              keyboardType="number-pad"
              value={amountText}
              onChangeText={(t) => setAmountText(t.replace(/\D/g, ''))}
            />
            <Text style={styles.plannedHint}>
              Planned Amount : {formatRupees(computed.installment.expectedAmount)} • Already Received :{' '}
              {formatRupees(computed.receivedAmount)}
            </Text>

            <Text style={styles.label}>Remarks (Optional)</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g., Paid partial amount / Cash"
              placeholderTextColor={COLORS.subtle}
              value={remark}
              onChangeText={setRemark}
            />

            <View style={styles.autoBanner}>
              <Ionicons name="checkmark-circle" size={18} color={COLORS.paid} />
              <Text style={styles.autoBannerText}>
                Balance will be updated automatically (append-only ledger)
              </Text>
            </View>

            <View style={styles.btnRow}>
              <Pressable style={styles.cancelBtn} onPress={onClose}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable style={styles.saveBtn} onPress={handleSavePress}>
                <Text style={styles.saveBtnText}>Save Payment</Text>
              </Pressable>
            </View>
          </View>

          {/* Existing Payments on this Installment — Append-Only Void / Restore */}
          {(computed.activePayments.length > 0 || computed.voidedPayments.length > 0) && (
            <View style={styles.historySection}>
              <Text style={styles.historyTitle}>
                Payment History (Entry #{computed.installment.serialNo})
              </Text>
              <Text style={styles.historySub}>
                Payments are never overwritten or deleted. To correct a mistake, VOID it with a reason and record a replacement.
              </Text>

              {computed.activePayments.map((p) => (
                <View key={p.id} style={styles.paymentCard}>
                  <View style={styles.paymentHeader}>
                    <View>
                      <Text style={styles.paymentAmt}>{formatRupees(p.amount)}</Text>
                      <Text style={styles.paymentMeta}>
                        {formatDisplayDate(p.paymentDate)} {p.remark ? `• ${p.remark}` : ''}
                      </Text>
                    </View>
                    <Pressable
                      style={styles.voidToggleBtn}
                      onPress={() =>
                        setVoidingPaymentId((prev) => (prev === p.id ? null : p.id))
                      }
                    >
                      <Text style={styles.voidToggleText}>Void</Text>
                    </Pressable>
                  </View>

                  {voidingPaymentId === p.id && (
                    <View style={styles.voidBox}>
                      <TextInput
                        style={styles.input}
                        placeholder="Required reason to void (e.g., Wrong amount entered)"
                        placeholderTextColor={COLORS.subtle}
                        value={voidReason}
                        onChangeText={setVoidReason}
                      />
                      <Pressable
                        style={styles.confirmVoidBtn}
                        onPress={() => handleConfirmVoid(p.id)}
                      >
                        <Text style={styles.confirmVoidText}>Confirm Void & Replace</Text>
                      </Pressable>
                    </View>
                  )}
                </View>
              ))}

              {computed.voidedPayments.map((p) => (
                <View key={p.id} style={[styles.paymentCard, styles.voidedCard]}>
                  <View style={styles.paymentHeader}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.paymentAmt, styles.strike]}>
                        {formatRupees(p.amount)} (VOIDED)
                      </Text>
                      <Text style={styles.paymentMeta}>
                        Reason: {p.voidReason || 'Not specified'}
                      </Text>
                    </View>
                    <Pressable
                      style={styles.restoreBtn}
                      onPress={() => onRestorePayment(p.id)}
                    >
                      <Text style={styles.restoreBtnText}>Restore</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  safe: {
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: {
    color: COLORS.goldLight,
    fontSize: 18,
    fontWeight: '800',
  },
  topSub: {
    color: COLORS.muted,
    fontSize: 12,
  },
  body: {
    padding: 16,
    paddingBottom: 40,
    gap: 16,
  },
  replaceBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(212,168,58,0.14)',
    borderWidth: 1,
    borderColor: COLORS.gold,
    borderRadius: 12,
    padding: 12,
  },
  replaceBannerText: {
    color: COLORS.goldLight,
    fontSize: 12,
    fontWeight: '700',
    flex: 1,
  },
  formCard: {
    backgroundColor: COLORS.bgSurface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    padding: 16,
    gap: 10,
  },
  label: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 4,
  },
  readOnlyBox: {
    backgroundColor: COLORS.bgElevated,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  readOnlyText: {
    color: COLORS.cream,
    fontSize: 15,
    fontWeight: '700',
  },
  input: {
    backgroundColor: COLORS.bgInput,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 12,
    paddingHorizontal: 14,
    minHeight: 48,
    color: COLORS.cream,
    fontSize: 15,
  },
  amountInput: {
    backgroundColor: COLORS.bgInput,
    borderWidth: 1.5,
    borderColor: COLORS.gold,
    borderRadius: 12,
    paddingHorizontal: 14,
    minHeight: 56,
    color: COLORS.goldLight,
    fontSize: 22,
    fontWeight: '900',
  },
  plannedHint: {
    color: COLORS.subtle,
    fontSize: 12,
    fontWeight: '600',
  },
  autoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.paidBg,
    borderRadius: 10,
    padding: 10,
    marginTop: 4,
  },
  autoBannerText: {
    color: '#86EFAC',
    fontSize: 12,
    fontWeight: '700',
    flex: 1,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  cancelBtn: {
    flex: 1,
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    color: COLORS.cream,
    fontSize: 15,
    fontWeight: '700',
  },
  saveBtn: {
    flex: 1.4,
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: COLORS.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    color: '#11100C',
    fontSize: 15,
    fontWeight: '800',
  },
  historySection: {
    gap: 10,
  },
  historyTitle: {
    color: COLORS.goldLight,
    fontSize: 15,
    fontWeight: '800',
  },
  historySub: {
    color: COLORS.subtle,
    fontSize: 12,
  },
  paymentCard: {
    backgroundColor: COLORS.bgSurface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    padding: 12,
    gap: 10,
  },
  voidedCard: {
    opacity: 0.72,
    borderColor: COLORS.missed,
  },
  paymentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  paymentAmt: {
    color: COLORS.paid,
    fontSize: 16,
    fontWeight: '800',
  },
  strike: {
    color: COLORS.missed,
    textDecorationLine: 'line-through',
  },
  paymentMeta: {
    color: COLORS.subtle,
    fontSize: 12,
    marginTop: 2,
  },
  voidToggleBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: COLORS.missedBg,
    borderWidth: 1,
    borderColor: COLORS.missed,
  },
  voidToggleText: {
    color: '#FCA5A5',
    fontSize: 12,
    fontWeight: '800',
  },
  voidBox: {
    gap: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderSubtle,
  },
  confirmVoidBtn: {
    minHeight: 42,
    borderRadius: 10,
    backgroundColor: COLORS.missed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmVoidText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  restoreBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
  },
  restoreBtnText: {
    color: COLORS.goldLight,
    fontSize: 12,
    fontWeight: '700',
  },
});
