import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as LocalAuthentication from 'expo-local-authentication';
import { BrandEmblem } from '../components/BrandEmblem';
import { hashPin, verifyPin } from '../db/storage';
import { COLORS } from '../theme';
import type { AppSettings } from '../types/ledger';

export interface RNOnboardingPayload {
  accountHolderName: string;
  businessName: string;
  ownerMobile: string;
  ownerEmail: string;
  pinHash: string;
  pinSalt: string;
  biometricEnabled: boolean;
}

interface AuthLockScreenProps {
  settings: AppSettings;
  mode: 'ONBOARDING' | 'UNLOCK' | 'SETUP';
  onUnlocked: () => void;
  onCompleteOnboarding: (payload: RNOnboardingPayload) => void;
  onPinConfigured: (payload: {
    ownerMobile: string;
    pinHash: string;
    pinSalt: string;
    biometricEnabled: boolean;
  }) => void;
}

export const AuthLockScreen: React.FC<AuthLockScreenProps> = ({
  settings,
  mode,
  onUnlocked,
  onCompleteOnboarding,
  onPinConfigured,
}) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [holderName, setHolderName] = useState(settings.accountHolderName || '');
  const [bizName, setBizName] = useState(settings.businessName || 'Micro Finance');
  const [mobile, setMobile] = useState(settings.ownerMobile || '');
  const [email, setEmail] = useState(settings.ownerEmail || '');
  const [confirmed, setConfirmed] = useState(false);

  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [biometricAvailable, setBiometricAvailable] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const hasHardware = await LocalAuthentication.hasHardwareAsync();
        const enrolled = await LocalAuthentication.isEnrolledAsync();
        setBiometricAvailable(hasHardware && enrolled);
      } catch {
        setBiometricAvailable(false);
      }
    })();
  }, []);

  const handleBiometric = async () => {
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock Micro Finance Ledger',
        fallbackLabel: 'Use 4-Digit PIN',
      });
      if (result.success) {
        onUnlocked();
      }
    } catch {
      setError('Biometric authentication unavailable. Please enter your PIN.');
    }
  };

  const handleStep1Next = () => {
    setError(null);
    if (!holderName.trim()) {
      setError('Please enter Account Holder Name.');
      return;
    }
    if (mobile.replace(/\D/g, '').length < 10) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    setStep(2);
  };

  const handleCreateAccount = async () => {
    setError(null);
    if (!confirmed) {
      setError('Please confirm your account holder name, mobile number, and email.');
      return;
    }
    if (!/^\d{4}$/.test(pin)) {
      setError('Please enter a 4-digit Private PIN.');
      return;
    }
    if (pin !== confirmPin) {
      setError('Private PINs do not match.');
      return;
    }
    const { hash, salt } = await hashPin(pin);
    onCompleteOnboarding({
      accountHolderName: holderName.trim(),
      businessName: bizName.trim() || 'Micro Finance',
      ownerMobile: mobile.trim(),
      ownerEmail: email.trim(),
      pinHash: hash,
      pinSalt: salt,
      biometricEnabled: biometricAvailable,
    });
  };

  const handleSubmit = async () => {
    setError(null);
    if (!/^\d{4}$/.test(pin)) {
      setError('Please enter a 4-digit numeric PIN.');
      return;
    }

    if (mode === 'SETUP') {
      if (pin !== confirmPin) {
        setError('PINs do not match. Please re-enter.');
        return;
      }
      const { hash, salt } = await hashPin(pin);
      onPinConfigured({
        ownerMobile: mobile.trim(),
        pinHash: hash,
        pinSalt: salt,
        biometricEnabled: biometricAvailable,
      });
      return;
    }

    if (!settings.pinHash || !settings.pinSalt) {
      onUnlocked();
      return;
    }

    const ok = await verifyPin(pin, settings.pinHash, settings.pinSalt);
    if (ok) {
      onUnlocked();
    } else {
      setError('Incorrect Private PIN. Please try again.');
      setPin('');
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.card}>
          <BrandEmblem size={72} />
          <Text style={styles.title}>{settings.businessName || 'Micro Finance'}</Text>
          <Text style={styles.subtitle}>
            {mode === 'ONBOARDING'
              ? step === 1
                ? 'Link & Create Your Account (Step 1 of 2)'
                : 'Confirm Details & Set Private PIN (Step 2 of 2)'
              : mode === 'SETUP'
              ? 'Change Private 4-Digit PIN'
              : `Welcome back${settings.accountHolderName ? `, ${settings.accountHolderName}` : ''}`}
          </Text>

          {mode === 'ONBOARDING' ? (
            step === 1 ? (
              <View style={styles.form}>
                <View style={styles.inputRow}>
                  <Ionicons name="person-outline" size={20} color={COLORS.gold} />
                  <TextInput
                    style={styles.input}
                    placeholder="Account Holder Name *"
                    placeholderTextColor={COLORS.subtle}
                    value={holderName}
                    onChangeText={setHolderName}
                  />
                </View>

                <View style={styles.inputRow}>
                  <Ionicons name="business-outline" size={20} color={COLORS.gold} />
                  <TextInput
                    style={styles.input}
                    placeholder="Business / Finance Name"
                    placeholderTextColor={COLORS.subtle}
                    value={bizName}
                    onChangeText={setBizName}
                  />
                </View>

                <View style={styles.inputRow}>
                  <Ionicons name="phone-portrait-outline" size={20} color={COLORS.gold} />
                  <TextInput
                    style={styles.input}
                    placeholder="Connect Mobile Number *"
                    placeholderTextColor={COLORS.subtle}
                    keyboardType="phone-pad"
                    value={mobile}
                    onChangeText={setMobile}
                    maxLength={15}
                  />
                </View>

                <View style={styles.inputRow}>
                  <Ionicons name="mail-outline" size={20} color={COLORS.gold} />
                  <TextInput
                    style={styles.input}
                    placeholder="Confirm Email Address *"
                    placeholderTextColor={COLORS.subtle}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    value={email}
                    onChangeText={setEmail}
                  />
                </View>

                {error && <Text style={styles.errorText}>{error}</Text>}

                <Pressable style={styles.loginBtn} onPress={handleStep1Next}>
                  <Text style={styles.loginBtnText}>Continue to Confirm →</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.form}>
                <View style={styles.summaryBox}>
                  <View style={styles.summaryHead}>
                    <Text style={styles.summaryTitle}>Confirm Account Details</Text>
                    <Pressable onPress={() => setStep(1)}>
                      <Text style={styles.editLink}>Edit</Text>
                    </Pressable>
                  </View>
                  <Text style={styles.summaryLine}>Holder: {holderName}</Text>
                  <Text style={styles.summaryLine}>Business: {bizName || 'Micro Finance'}</Text>
                  <Text style={styles.summaryLineGreen}>Mobile: {mobile}</Text>
                  <Text style={styles.summaryLineGreen}>Email: {email}</Text>
                </View>

                <Pressable
                  style={styles.checkRow}
                  onPress={() => {
                    setConfirmed((v) => !v);
                    setError(null);
                  }}
                >
                  <Ionicons
                    name={confirmed ? 'checkbox' : 'square-outline'}
                    size={22}
                    color={confirmed ? COLORS.goldLight : COLORS.subtle}
                  />
                  <Text style={styles.checkText}>
                    I confirm my account holder name, mobile number, and email are correct.
                  </Text>
                </Pressable>

                <View style={styles.inputRow}>
                  <Ionicons name="lock-closed-outline" size={20} color={COLORS.gold} />
                  <TextInput
                    style={styles.input}
                    placeholder="Set Private 4-Digit PIN"
                    placeholderTextColor={COLORS.subtle}
                    keyboardType="number-pad"
                    secureTextEntry={!showPin}
                    value={pin}
                    onChangeText={(t) => setPin(t.replace(/\D/g, '').slice(0, 4))}
                    maxLength={4}
                  />
                  <Pressable onPress={() => setShowPin((v) => !v)} hitSlop={10}>
                    <Ionicons
                      name={showPin ? 'eye-off-outline' : 'eye-outline'}
                      size={20}
                      color={COLORS.muted}
                    />
                  </Pressable>
                </View>

                <View style={styles.inputRow}>
                  <Ionicons name="shield-checkmark-outline" size={20} color={COLORS.gold} />
                  <TextInput
                    style={styles.input}
                    placeholder="Confirm Private 4-Digit PIN"
                    placeholderTextColor={COLORS.subtle}
                    keyboardType="number-pad"
                    secureTextEntry={!showPin}
                    value={confirmPin}
                    onChangeText={(t) => setConfirmPin(t.replace(/\D/g, '').slice(0, 4))}
                    maxLength={4}
                  />
                </View>

                {error && <Text style={styles.errorText}>{error}</Text>}

                <Pressable style={styles.loginBtn} onPress={handleCreateAccount}>
                  <Text style={styles.loginBtnText}>Create Account &amp; Go Home</Text>
                </Pressable>
              </View>
            )
          ) : (
            <View style={styles.form}>
              <View style={styles.inputRow}>
                <Ionicons name="lock-closed-outline" size={20} color={COLORS.gold} />
                <TextInput
                  style={styles.input}
                  placeholder={mode === 'SETUP' ? 'Create New 4-Digit PIN' : 'Enter Private 4-Digit PIN'}
                  placeholderTextColor={COLORS.subtle}
                  keyboardType="number-pad"
                  secureTextEntry={!showPin}
                  value={pin}
                  onChangeText={(t) => setPin(t.replace(/\D/g, '').slice(0, 4))}
                  maxLength={4}
                />
                <Pressable onPress={() => setShowPin((v) => !v)} hitSlop={10}>
                  <Ionicons
                    name={showPin ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={COLORS.muted}
                  />
                </Pressable>
              </View>

              {mode === 'SETUP' && (
                <View style={styles.inputRow}>
                  <Ionicons name="shield-checkmark-outline" size={20} color={COLORS.gold} />
                  <TextInput
                    style={styles.input}
                    placeholder="Confirm 4-Digit PIN"
                    placeholderTextColor={COLORS.subtle}
                    keyboardType="number-pad"
                    secureTextEntry={!showPin}
                    value={confirmPin}
                    onChangeText={(t) => setConfirmPin(t.replace(/\D/g, '').slice(0, 4))}
                    maxLength={4}
                  />
                </View>
              )}

              {error && <Text style={styles.errorText}>{error}</Text>}

              <Pressable style={styles.loginBtn} onPress={handleSubmit}>
                <Text style={styles.loginBtnText}>
                  {mode === 'SETUP' ? 'Save PIN' : 'Unlock & Open Home'}
                </Text>
              </Pressable>

              {mode === 'UNLOCK' && biometricAvailable && settings.biometricEnabled && (
                <Pressable style={styles.fingerprintBtn} onPress={handleBiometric}>
                  <Ionicons name="finger-print-outline" size={44} color={COLORS.goldLight} />
                  <Text style={styles.fingerprintLabel}>Tap to Unlock with Fingerprint</Text>
                </Pressable>
              )}
            </View>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bgCanvas,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    alignItems: 'center',
    backgroundColor: COLORS.bgSurface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    paddingHorizontal: 20,
    paddingVertical: 26,
  },
  title: {
    marginTop: 12,
    fontSize: 25,
    fontWeight: '800',
    color: COLORS.goldLight,
  },
  subtitle: {
    marginTop: 4,
    fontSize: 13,
    color: COLORS.muted,
    fontWeight: '600',
    textAlign: 'center',
  },
  form: {
    width: '100%',
    marginTop: 20,
    gap: 12,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.bgInput,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 14,
    paddingHorizontal: 14,
    minHeight: 52,
    gap: 10,
  },
  input: {
    flex: 1,
    color: COLORS.cream,
    fontSize: 15,
    fontWeight: '600',
  },
  summaryBox: {
    backgroundColor: COLORS.bgCanvas,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    padding: 14,
    gap: 4,
  },
  summaryHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  summaryTitle: {
    color: COLORS.goldLight,
    fontSize: 13,
    fontWeight: '800',
  },
  editLink: {
    color: COLORS.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  summaryLine: {
    color: COLORS.cream,
    fontSize: 13,
    fontWeight: '600',
  },
  summaryLineGreen: {
    color: COLORS.paid,
    fontSize: 13,
    fontWeight: '700',
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.bgElevated,
    borderRadius: 12,
    padding: 12,
  },
  checkText: {
    flex: 1,
    color: COLORS.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  errorText: {
    color: COLORS.missed,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  loginBtn: {
    marginTop: 4,
    minHeight: 52,
    borderRadius: 14,
    backgroundColor: COLORS.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loginBtnText: {
    color: '#11100C',
    fontSize: 16,
    fontWeight: '800',
  },
  fingerprintBtn: {
    marginTop: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  fingerprintLabel: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: '600',
  },
});
