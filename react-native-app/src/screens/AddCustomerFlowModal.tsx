import React, { useMemo, useState } from 'react';
import {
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
import { COLORS } from '../theme';
import type { CollectionType, RouteArea, Weekday } from '../types/ledger';

interface AddCustomerFlowModalProps {
  visible: boolean;
  nextCustomerNo: number;
  routes: RouteArea[];
  onClose: () => void;
  onSave: (payload: {
    name: string;
    mobile: string;
    place: string;
    notes: string;
    repaymentAmount: number;
    upfrontDeduction: number;
    collectionType: CollectionType;
    installmentAmount: number;
    startDate: string;
    weeklyWeekday?: Weekday;
    routeId?: string;
  }) => void;
}

export const AddCustomerFlowModal: React.FC<AddCustomerFlowModalProps> = ({
  visible,
  nextCustomerNo,
  routes,
  onClose,
  onSave,
}) => {
  const todayISO = getTodayISO();
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [place, setPlace] = useState('');
  const [notes, setNotes] = useState('');
  const [repaymentText, setRepaymentText] = useState('10000');
  const [upfrontText, setUpfrontText] = useState('1000');

  const [collectionType, setCollectionType] = useState<CollectionType>('DAILY');
  const [installmentText, setInstallmentText] = useState('100');
  const [startDate, setStartDate] = useState(todayISO);
  const [weeklyWeekday, setWeeklyWeekday] = useState<Weekday>(getISOWeekday(todayISO));
  const [routeId, setRouteId] = useState<string | undefined>(routes[0]?.id);
  const [error, setError] = useState<string | null>(null);

  const repaymentAmount = parseInt(repaymentText.replace(/\D/g, ''), 10) || 0;
  const upfrontDeduction = parseInt(upfrontText.replace(/\D/g, ''), 10) || 0;
  const installmentAmount = parseInt(installmentText.replace(/\D/g, ''), 10) || 0;

  const preview = useMemo(() => {
    if (repaymentAmount <= 0 || installmentAmount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      return null;
    }
    try {
      return generateSchedule({
        repaymentAmount,
        installmentAmount,
        collectionType,
        startDate,
        weeklyWeekday: collectionType === 'WEEKLY' ? weeklyWeekday : undefined,
      });
    } catch {
      return null;
    }
  }, [repaymentAmount, installmentAmount, collectionType, startDate, weeklyWeekday]);

  const resetAndClose = () => {
    setStep(1);
    setName('');
    setMobile('');
    setPlace('');
    setNotes('');
    setRepaymentText('10000');
    setUpfrontText('1000');
    setCollectionType('DAILY');
    setInstallmentText('100');
    setStartDate(getTodayISO());
    setError(null);
    onClose();
  };

  const handleSelectType = (type: CollectionType) => {
    setCollectionType(type);
    if (type === 'DAILY') setInstallmentText('100');
    else if (type === 'WEEKLY') setInstallmentText('700');
    else setInstallmentText('3000');
  };

  const handleNextFromStep1 = () => {
    setError(null);
    if (!name.trim()) {
      setError('Customer name is required.');
      return;
    }
    if (!mobile.trim()) {
      setError('Mobile number is required.');
      return;
    }
    if (repaymentAmount <= 0) {
      setError('Repayment amount must be a positive whole number.');
      return;
    }
    setStep(2);
  };

  const handleSave = () => {
    setError(null);
    if (!preview) {
      setError('Enter valid positive integer amounts and date (YYYY-MM-DD).');
      return;
    }
    onSave({
      name: name.trim(),
      mobile: mobile.trim(),
      place: place.trim(),
      notes: notes.trim(),
      repaymentAmount,
      upfrontDeduction,
      collectionType,
      installmentAmount,
      startDate,
      weeklyWeekday: collectionType === 'WEEKLY' ? weeklyWeekday : undefined,
      routeId: collectionType === 'WEEKLY' ? routeId : undefined,
    });
    resetAndClose();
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
    <Modal visible={visible} animationType="slide" onRequestClose={resetAndClose}>
      <SafeAreaView style={styles.safe}>
        {/* Top bar */}
        <View style={styles.topBar}>
          <Pressable
            style={styles.backBtn}
            onPress={() => (step === 1 ? resetAndClose() : setStep((s) => (s - 1) as 1 | 2))}
          >
            <Ionicons name="arrow-back" size={22} color={COLORS.goldLight} />
          </Pressable>
          <View style={styles.topCenter}>
            <Text style={styles.topTitle}>{stepTitle}</Text>
            <Text style={styles.topSub}>
              A/C No: #{formatCustomerNo(nextCustomerNo)} • Step {step} of 3
            </Text>
          </View>
          <Pressable style={styles.backBtn} onPress={resetAndClose}>
            <Ionicons name="close" size={22} color={COLORS.muted} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {error && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          {/* STEP 1: Screen 4 — Basic Details & Loan Amount */}
          {step === 1 && (
            <View style={styles.section}>
              <Text style={styles.groupHeading}>Customer Details</Text>

              <Text style={styles.label}>Name *</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g., Ramesh"
                placeholderTextColor={COLORS.subtle}
                value={name}
                onChangeText={setName}
              />

              <Text style={styles.label}>Mobile Number *</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g., 9876543210"
                placeholderTextColor={COLORS.subtle}
                keyboardType="phone-pad"
                value={mobile}
                onChangeText={setMobile}
              />

              <Text style={styles.label}>Place / Address</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g., Trichy - Cantonment"
                placeholderTextColor={COLORS.subtle}
                value={place}
                onChangeText={setPlace}
              />

              <Text style={styles.label}>Notes (Optional)</Text>
              <TextInput
                style={styles.input}
                placeholder="Shop / work / reference"
                placeholderTextColor={COLORS.subtle}
                value={notes}
                onChangeText={setNotes}
              />

              <Text style={[styles.groupHeading, { marginTop: 14 }]}>Loan Details</Text>

              <Text style={styles.label}>Loan Amount (Repayable ₹) *</Text>
              <TextInput
                style={styles.input}
                keyboardType="number-pad"
                value={repaymentText}
                onChangeText={(t) => setRepaymentText(t.replace(/\D/g, ''))}
              />

              <Text style={styles.label}>Upfront Deduction (₹, stored separately)</Text>
              <TextInput
                style={styles.input}
                keyboardType="number-pad"
                value={upfrontText}
                onChangeText={(t) => setUpfrontText(t.replace(/\D/g, ''))}
              />

              <Pressable style={styles.goldBtn} onPress={handleNextFromStep1}>
                <Text style={styles.goldBtnText}>Next →</Text>
              </Pressable>
            </View>
          )}

          {/* STEP 2: Screen 5 — Select Collection Type */}
          {step === 2 && (
            <View style={styles.section}>
              {(
                [
                  {
                    type: 'DAILY' as CollectionType,
                    title: 'Daily Collection',
                    desc: 'Every day for N days (e.g., ₹100/day)',
                    icon: 'today-outline' as const,
                  },
                  {
                    type: 'WEEKLY' as CollectionType,
                    title: 'Weekly Collection',
                    desc: 'Once a week on chosen weekday + route (e.g., ₹700/wk)',
                    icon: 'calendar-outline' as const,
                  },
                  {
                    type: 'MONTHLY' as CollectionType,
                    title: 'Monthly Collection',
                    desc: 'Same day each month with short-month & leap handling',
                    icon: 'calendar-number-outline' as const,
                  },
                ]
              ).map((item) => {
                const active = collectionType === item.type;
                return (
                  <Pressable
                    key={item.type}
                    style={[styles.typeCard, active && styles.typeCardActive]}
                    onPress={() => handleSelectType(item.type)}
                  >
                    <View style={styles.typeIconBox}>
                      <Ionicons name={item.icon} size={26} color={COLORS.goldLight} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.typeTitle}>{item.title}</Text>
                      <Text style={styles.typeDesc}>{item.desc}</Text>
                    </View>
                    <Ionicons
                      name={active ? 'checkmark-circle' : 'ellipse-outline'}
                      size={24}
                      color={active ? COLORS.goldLight : COLORS.subtle}
                    />
                  </Pressable>
                );
              })}

              <Pressable style={styles.goldBtn} onPress={() => setStep(3)}>
                <Text style={styles.goldBtnText}>Next →</Text>
              </Pressable>
            </View>
          )}

          {/* STEP 3: Screens 6, 7, 8 — Daily / Weekly / Monthly Setup with Auto Dates */}
          {step === 3 && (
            <View style={styles.section}>
              <View style={styles.summaryRow}>
                <View style={styles.summaryPill}>
                  <Text style={styles.summaryPillLabel}>Repayable</Text>
                  <Text style={styles.summaryPillVal}>{formatRupees(repaymentAmount)}</Text>
                </View>
                <View style={styles.summaryPill}>
                  <Text style={styles.summaryPillLabel}>Upfront</Text>
                  <Text style={styles.summaryPillVal}>{formatRupees(upfrontDeduction)}</Text>
                </View>
              </View>

              <Text style={styles.label}>
                {collectionType === 'DAILY'
                  ? 'Daily Collection Amount (₹) *'
                  : collectionType === 'WEEKLY'
                  ? 'Weekly Collection Amount (₹) *'
                  : 'Monthly Collection Amount (₹) *'}
              </Text>
              <TextInput
                style={styles.input}
                keyboardType="number-pad"
                value={installmentText}
                onChangeText={(t) => setInstallmentText(t.replace(/\D/g, ''))}
              />

              <Text style={styles.label}>Start Date (YYYY-MM-DD) *</Text>
              <TextInput
                style={styles.input}
                value={startDate}
                onChangeText={setStartDate}
                placeholder="2026-11-29"
                placeholderTextColor={COLORS.subtle}
              />

              {collectionType === 'WEEKLY' && (
                <>
                  <Text style={styles.label}>Collection Weekday</Text>
                  <View style={styles.chipRow}>
                    {([1, 2, 3, 4, 5, 6, 7] as Weekday[]).map((wd) => {
                      const active = weeklyWeekday === wd;
                      return (
                        <Pressable
                          key={wd}
                          style={[styles.chip, active && styles.chipActive]}
                          onPress={() => setWeeklyWeekday(wd)}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>
                            {WEEKDAY_LABELS[wd].short}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <Text style={styles.label}>Assign Route / Area</Text>
                  <View style={styles.chipRow}>
                    {routes.map((r) => {
                      const active = routeId === r.id;
                      return (
                        <Pressable
                          key={r.id}
                          style={[styles.chip, active && styles.chipActive]}
                          onPress={() => setRouteId(r.id)}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>
                            {r.name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              )}

              {preview && (
                <View style={styles.previewBox}>
                  <View style={styles.autoBanner}>
                    <Ionicons name="checkmark-circle" size={18} color={COLORS.paid} />
                    <Text style={styles.autoBannerText}>
                      {collectionType === 'DAILY'
                        ? `Dates calculated automatically (${preview.totalInstallments} days)`
                        : collectionType === 'WEEKLY'
                        ? `${preview.totalInstallments} ${WEEKDAY_LABELS[weeklyWeekday].full}s created automatically`
                        : `${preview.totalInstallments} monthly dates created automatically`}
                    </Text>
                  </View>

                  <View style={styles.previewGrid}>
                    <Text style={styles.previewLine}>
                      Total Installments: <Text style={styles.previewBold}>{preview.totalInstallments}</Text>
                    </Text>
                    <Text style={styles.previewLine}>
                      End Date (Auto): <Text style={styles.previewBold}>{formatLongDate(preview.endDate)}</Text>
                    </Text>
                    <Text style={styles.previewLine}>
                      Last Installment:{' '}
                      <Text style={styles.previewBold}>{formatRupees(preview.lastInstallmentAmount)}</Text>
                    </Text>
                    <Text style={styles.previewLine}>
                      First Dates:{' '}
                      <Text style={styles.previewBold}>
                        {preview.firstDates.map(formatDisplayDate).join(', ')}
                      </Text>
                    </Text>
                  </View>
                </View>
              )}

              <Pressable style={styles.goldBtn} onPress={handleSave}>
                <Text style={styles.goldBtnText}>Save Customer</Text>
              </Pressable>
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
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSubtle,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.bgSurface,
  },
  topCenter: {
    alignItems: 'center',
  },
  topTitle: {
    color: COLORS.goldLight,
    fontSize: 18,
    fontWeight: '800',
  },
  topSub: {
    color: COLORS.subtle,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  body: {
    padding: 16,
    paddingBottom: 40,
  },
  errorBox: {
    backgroundColor: COLORS.missedBg,
    borderColor: COLORS.missed,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  errorText: {
    color: '#FCA5A5',
    fontSize: 13,
    fontWeight: '700',
  },
  section: {
    gap: 10,
  },
  groupHeading: {
    color: COLORS.goldLight,
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 2,
  },
  label: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 4,
  },
  input: {
    backgroundColor: COLORS.bgInput,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 12,
    minHeight: 50,
    paddingHorizontal: 14,
    color: COLORS.cream,
    fontSize: 15,
    fontWeight: '600',
  },
  typeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.bgSurface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    padding: 16,
  },
  typeCardActive: {
    borderColor: COLORS.gold,
    backgroundColor: 'rgba(212, 168, 58, 0.10)',
  },
  typeIconBox: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeTitle: {
    color: COLORS.cream,
    fontSize: 16,
    fontWeight: '800',
  },
  typeDesc: {
    marginTop: 3,
    color: COLORS.subtle,
    fontSize: 12,
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 10,
  },
  summaryPill: {
    flex: 1,
    backgroundColor: COLORS.bgSurface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    padding: 12,
  },
  summaryPillLabel: {
    color: COLORS.subtle,
    fontSize: 11,
    fontWeight: '700',
  },
  summaryPillVal: {
    marginTop: 2,
    color: COLORS.goldLight,
    fontSize: 16,
    fontWeight: '800',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: COLORS.bgSurface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
  },
  chipActive: {
    backgroundColor: COLORS.gold,
    borderColor: COLORS.gold,
  },
  chipText: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: '700',
  },
  chipTextActive: {
    color: '#11100C',
  },
  previewBox: {
    marginTop: 8,
    backgroundColor: COLORS.bgSurface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    padding: 14,
    gap: 10,
  },
  autoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.paidBg,
    borderRadius: 10,
    padding: 10,
  },
  autoBannerText: {
    color: '#86EFAC',
    fontSize: 12,
    fontWeight: '700',
    flex: 1,
  },
  previewGrid: {
    gap: 4,
  },
  previewLine: {
    color: COLORS.muted,
    fontSize: 13,
  },
  previewBold: {
    color: COLORS.cream,
    fontWeight: '800',
  },
  goldBtn: {
    marginTop: 14,
    minHeight: 54,
    borderRadius: 14,
    backgroundColor: COLORS.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goldBtnText: {
    color: '#11100C',
    fontSize: 16,
    fontWeight: '800',
  },
});
