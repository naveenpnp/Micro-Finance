import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Delete,
  Fingerprint,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { hashPin, verifyPin } from '../engine/cryptoBackup';
import type { GoogleAccountProfile } from '../services/googleDrive';
import { BrandEmblem } from './BrandEmblem';

export interface OnboardingPayload {
  accountHolderName: string;
  businessName: string;
  mobileNumber: string;
  email: string;
  pinHash: string;
  pinSalt: string;
}

interface AuthLockScreenProps {
  mode: 'ONBOARDING' | 'UNLOCK' | 'SETUP_PIN';
  storedPinHash?: string;
  storedPinSalt?: string;
  biometricEnabled?: boolean;
  googleProfile: GoogleAccountProfile | null;
  accountHolderName?: string;
  businessName?: string;
  email?: string;
  mobileNumber: string;
  onUnlockSuccess: () => void;
  onSetPin: (hashHex: string, saltHex: string) => Promise<void>;
  onCompleteOnboarding?: (payload: OnboardingPayload) => Promise<void>;
  onGoogleSignIn: () => Promise<GoogleAccountProfile>;
  onSkipToOffline?: () => void;
}

export const AuthLockScreen: React.FC<AuthLockScreenProps> = ({
  mode,
  storedPinHash,
  storedPinSalt,
  biometricEnabled,
  googleProfile,
  accountHolderName = '',
  businessName = 'Micro Finance',
  email = '',
  mobileNumber,
  onUnlockSuccess,
  onSetPin,
  onCompleteOnboarding,
  onGoogleSignIn,
  onSkipToOffline,
}) => {
  // Onboarding wizard state
  const [step, setStep] = useState<1 | 2>(1);
  const [holderNameDraft, setHolderNameDraft] = useState(
    accountHolderName || googleProfile?.displayName || ''
  );
  const [businessDraft, setBusinessDraft] = useState(businessName || 'Micro Finance');
  const [mobileDraft, setMobileDraft] = useState(mobileNumber || '');
  const [emailDraft, setEmailDraft] = useState(email || googleProfile?.email || '');
  const [detailsConfirmed, setDetailsConfirmed] = useState(false);
  const [onboardingPin, setOnboardingPin] = useState('');
  const [onboardingPinConfirm, setOnboardingPinConfirm] = useState('');

  // Keypad state for UNLOCK / SETUP_PIN
  const [pin, setPin] = useState('');
  const [confirmStepPin, setConfirmStepPin] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [legalModal, setLegalModal] = useState<'PRIVACY' | 'TERMS' | null>(null);

  useEffect(() => {
    if (googleProfile) {
      setHolderNameDraft((prev) => prev || googleProfile.displayName || '');
      setEmailDraft((prev) => prev || googleProfile.email || '');
    }
  }, [googleProfile]);

  const handleGoogleLink = async () => {
    setError('');
    setBusy(true);
    try {
      const profile = await onGoogleSignIn();
      if (profile.displayName) setHolderNameDraft(profile.displayName);
      if (profile.email) setEmailDraft(profile.email);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In cancelled.');
    } finally {
      setBusy(false);
    }
  };

  const handleOnboardingStep1Next = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanName = holderNameDraft.trim();
    const cleanMobile = mobileDraft.replace(/\D/g, '');
    const cleanEmail = emailDraft.trim();

    if (!cleanName) {
      setError('Please enter the Account Holder Name.');
      return;
    }
    if (cleanMobile.length < 10) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    setStep(2);
  };

  const handleCompleteCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!detailsConfirmed) {
      setError('Please confirm that your name, mobile number, and email are correct.');
      return;
    }
    if (!/^\d{4}$/.test(onboardingPin)) {
      setError('Please enter a 4-digit Private PIN.');
      return;
    }
    if (onboardingPin !== onboardingPinConfirm) {
      setError('Private PINs do not match. Please re-enter the same 4 digits.');
      return;
    }

    setBusy(true);
    try {
      const { hashHex, saltHex } = await hashPin(onboardingPin);
      if (onCompleteOnboarding) {
        await onCompleteOnboarding({
          accountHolderName: holderNameDraft.trim(),
          businessName: businessDraft.trim() || 'Micro Finance',
          mobileNumber: mobileDraft.trim(),
          email: emailDraft.trim(),
          pinHash: hashHex,
          pinSalt: saltHex,
        });
      }
      onUnlockSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create account.');
    } finally {
      setBusy(false);
    }
  };

  const handleDigit = async (digit: string) => {
    if (busy || pin.length >= 4) return;
    setError('');
    const next = pin + digit;
    setPin(next);

    if (next.length === 4) {
      if (mode === 'UNLOCK') {
        if (!storedPinHash || !storedPinSalt) {
          onUnlockSuccess();
          return;
        }
        setBusy(true);
        try {
          const ok = await verifyPin(next, storedPinHash, storedPinSalt);
          if (ok) {
            onUnlockSuccess();
          } else {
            setError('Incorrect Private PIN. Please try again.');
            setPin('');
          }
        } finally {
          setBusy(false);
        }
      } else if (mode === 'SETUP_PIN') {
        if (confirmStepPin === null) {
          setConfirmStepPin(next);
          setPin('');
        } else if (confirmStepPin === next) {
          setBusy(true);
          try {
            const { hashHex, saltHex } = await hashPin(next);
            await onSetPin(hashHex, saltHex);
            onUnlockSuccess();
          } finally {
            setBusy(false);
          }
        } else {
          setError('PINs did not match. Enter a new 4-digit PIN again.');
          setConfirmStepPin(null);
          setPin('');
        }
      }
    }
  };

  const handleBackspace = () => {
    if (busy) return;
    setPin((prev) => prev.slice(0, -1));
    setError('');
  };

  const handleBiometricUnlock = async () => {
    setError('');
    if (typeof window !== 'undefined' && 'PublicKeyCredential' in window) {
      onUnlockSuccess();
    } else {
      setError('Biometric hardware is unavailable on this browser. Please enter your PIN.');
    }
  };

  return (
    <div className="min-h-screen bg-[#070709] text-[#F3E8D0] flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-md rounded-3xl bg-[#121216] border border-[#D4A83A]/30 p-6 sm:p-8 shadow-2xl">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center">
          <BrandEmblem size="md" />
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-[#F0CB6B]">
            {businessName || 'Micro Finance'}
          </h1>
          <p className="mt-0.5 text-sm font-medium text-[#C8BFA8]">
            Collection Manager · தினசரி பேரேடு
          </p>
        </div>

        {/* MODE 1: FIRST-TIME ACCOUNT LINKING & ACCOUNT CREATION */}
        {mode === 'ONBOARDING' ? (
          <div className="mt-6">
            {/* Step Progress */}
            <div className="grid grid-cols-2 gap-2 mb-5">
              <div
                className={`rounded-xl px-3 py-2 text-center text-xs font-bold border ${
                  step === 1
                    ? 'bg-[#D4A83A]/15 border-[#D4A83A]/50 text-[#F0CB6B]'
                    : 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
                }`}
              >
                {step === 1 ? '1. Account & Link' : '✓ 1. Details Linked'}
              </div>
              <div
                className={`rounded-xl px-3 py-2 text-center text-xs font-bold border ${
                  step === 2
                    ? 'bg-[#D4A83A]/15 border-[#D4A83A]/50 text-[#F0CB6B]'
                    : 'bg-[#1A1A20] border-white/10 text-[#8E8778]'
                }`}
              >
                2. Confirm &amp; Create
              </div>
            </div>

            {step === 1 ? (
              <form onSubmit={handleOnboardingStep1Next} className="space-y-4">
                {/* Google Account Linking */}
                <div className="rounded-2xl bg-[#0C0C0E] border border-white/10 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#C8BFA8]">
                      Link Google Account (Optional)
                    </span>
                    {googleProfile && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Linked
                      </span>
                    )}
                  </div>

                  {googleProfile ? (
                    <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3 py-2 text-xs text-emerald-200">
                      <p className="font-semibold text-[#F3E8D0]">{googleProfile.displayName}</p>
                      <p className="text-emerald-300 truncate">{googleProfile.email}</p>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleGoogleLink}
                      className="gsi-material-button"
                    >
                      <div className="gsi-material-button-content-wrapper">
                        <div className="gsi-material-button-icon">
                          <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
                            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                            <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                          </svg>
                        </div>
                        <span>Link with Google Account</span>
                      </div>
                    </button>
                  )}
                </div>

                {/* Account Holder Name */}
                <div>
                  <label className="block text-xs font-semibold text-[#C8BFA8] mb-1">
                    Account Holder Name *
                  </label>
                  <div className="relative">
                    <User className="h-4 w-4 text-[#D4A83A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={holderNameDraft}
                      onChange={(e) => {
                        setHolderNameDraft(e.target.value);
                        setError('');
                      }}
                      placeholder="e.g., Naveen Kumar"
                      className="w-full min-h-[48px] rounded-xl bg-[#1C1C22] border border-white/10 pl-10 pr-4 text-sm text-[#F3E8D0] placeholder:text-[#8E8778] focus:border-[#D4A83A] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Business Name */}
                <div>
                  <label className="block text-xs font-semibold text-[#C8BFA8] mb-1">
                    Business / Finance Name
                  </label>
                  <div className="relative">
                    <Building2 className="h-4 w-4 text-[#D4A83A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={businessDraft}
                      onChange={(e) => setBusinessDraft(e.target.value)}
                      placeholder="Micro Finance"
                      className="w-full min-h-[48px] rounded-xl bg-[#1C1C22] border border-white/10 pl-10 pr-4 text-sm text-[#F3E8D0] placeholder:text-[#8E8778] focus:border-[#D4A83A] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Mobile Number */}
                <div>
                  <label className="block text-xs font-semibold text-[#C8BFA8] mb-1">
                    Connect Mobile Number *
                  </label>
                  <div className="relative">
                    <Phone className="h-4 w-4 text-[#D4A83A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      inputMode="numeric"
                      required
                      value={mobileDraft}
                      onChange={(e) => {
                        setMobileDraft(e.target.value.replace(/[^\d+\s-]/g, '').slice(0, 15));
                        setError('');
                      }}
                      placeholder="e.g., 9876543210"
                      className="w-full min-h-[48px] rounded-xl bg-[#1C1C22] border border-white/10 pl-10 pr-4 text-sm font-mono-num text-[#F3E8D0] placeholder:text-[#8E8778] focus:border-[#D4A83A] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Email Address */}
                <div>
                  <label className="block text-xs font-semibold text-[#C8BFA8] mb-1">
                    Confirm Email Address *
                  </label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-[#D4A83A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={emailDraft}
                      onChange={(e) => {
                        setEmailDraft(e.target.value);
                        setError('');
                      }}
                      placeholder="e.g., name@gmail.com"
                      className="w-full min-h-[48px] rounded-xl bg-[#1C1C22] border border-white/10 pl-10 pr-4 text-sm text-[#F3E8D0] placeholder:text-[#8E8778] focus:border-[#D4A83A] focus:outline-none"
                    />
                  </div>
                </div>

                {error && (
                  <div className="rounded-xl bg-red-500/12 border border-red-500/30 px-3.5 py-2.5 text-xs font-medium text-red-300">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full min-h-[50px] inline-flex items-center justify-center gap-2 rounded-xl btn-gold-metallic text-sm font-bold"
                >
                  Continue to Confirm
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            ) : (
              <form onSubmit={handleCompleteCreateAccount} className="space-y-4">
                {/* Confirmation Summary Card */}
                <div className="rounded-2xl bg-[#0C0C0E] border border-[#D4A83A]/30 p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-white/8">
                    <span className="font-bold text-[#F0CB6B]">Confirm Account Details</span>
                    <button
                      type="button"
                      onClick={() => {
                        setStep(1);
                        setError('');
                      }}
                      className="inline-flex items-center gap-1 text-[#C8BFA8] hover:text-[#F0CB6B]"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      Edit
                    </button>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#8E8778]">Account Holder</span>
                    <span className="font-semibold text-[#F3E8D0] text-right">{holderNameDraft}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#8E8778]">Business Name</span>
                    <span className="font-semibold text-[#F3E8D0] text-right">
                      {businessDraft.trim() || 'Micro Finance'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#8E8778]">Mobile Connected</span>
                    <span className="font-mono-num font-semibold text-emerald-400">{mobileDraft}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#8E8778]">Email Confirmed</span>
                    <span className="font-semibold text-emerald-400 truncate max-w-[200px]">
                      {emailDraft}
                    </span>
                  </div>
                </div>

                {/* Confirmation Checkbox */}
                <label className="flex items-start gap-3 rounded-xl bg-[#1A1A20] border border-white/10 p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={detailsConfirmed}
                    onChange={(e) => {
                      setDetailsConfirmed(e.target.checked);
                      setError('');
                    }}
                    className="mt-0.5 h-4 w-4 accent-[#D4A83A] shrink-0"
                  />
                  <span className="text-xs leading-relaxed text-[#C8BFA8]">
                    I confirm my account holder name, connected mobile number, and email address are correct.
                  </span>
                </label>

                {/* Private 4-Digit PIN Setup */}
                <div className="space-y-3 pt-1">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#F0CB6B]">
                    <Lock className="h-4 w-4" />
                    <span>Set Private 4-Digit PIN</span>
                  </div>
                  <p className="text-[11px] text-[#8E8778] -mt-1">
                    Used to unlock your ledger and confirm deleting any customer.
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-[#C8BFA8] mb-1">4-Digit PIN *</label>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        required
                        value={onboardingPin}
                        onChange={(e) => {
                          setOnboardingPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                          setError('');
                        }}
                        placeholder="••••"
                        className="w-full min-h-[48px] rounded-xl bg-[#1C1C22] border border-[#D4A83A]/35 px-3 text-center font-mono-num text-xl tracking-[0.45em] text-[#F3E8D0] focus:border-[#D4A83A] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#C8BFA8] mb-1">Confirm PIN *</label>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        required
                        value={onboardingPinConfirm}
                        onChange={(e) => {
                          setOnboardingPinConfirm(e.target.value.replace(/\D/g, '').slice(0, 4));
                          setError('');
                        }}
                        placeholder="••••"
                        className="w-full min-h-[48px] rounded-xl bg-[#1C1C22] border border-[#D4A83A]/35 px-3 text-center font-mono-num text-xl tracking-[0.45em] text-[#F3E8D0] focus:border-[#D4A83A] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {error && (
                  <div className="rounded-xl bg-red-500/12 border border-red-500/30 px-3.5 py-2.5 text-xs font-medium text-red-300">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl btn-gold-metallic text-sm font-bold disabled:opacity-50"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {busy ? 'Creating Account...' : 'Create Account & Go to Home'}
                </button>
              </form>
            )}

            <div className="mt-5 flex items-center justify-center gap-4 text-xs text-[#8E8778]">
              <button
                type="button"
                onClick={() => setLegalModal('PRIVACY')}
                className="underline hover:text-[#F3E8D0] min-h-[32px] px-2"
              >
                Privacy Policy
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={() => setLegalModal('TERMS')}
                className="underline hover:text-[#F3E8D0] min-h-[32px] px-2"
              >
                Terms of Use
              </button>
            </div>
          </div>
        ) : (
          /* MODE 2 & 3: UNLOCK OR CHANGE PIN KEYPAD */
          <div className="mt-6">
            <div className="text-center">
              <p className="text-base font-semibold text-[#F3E8D0]">
                {mode === 'UNLOCK'
                  ? `Welcome back${accountHolderName ? `, ${accountHolderName}` : ''}`
                  : confirmStepPin === null
                  ? 'Set New Private 4-Digit PIN'
                  : 'Re-enter Private PIN to Confirm'}
              </p>
              <p className="mt-1 text-xs text-[#8E8778]">
                {mode === 'UNLOCK'
                  ? 'Enter your Private 4-Digit PIN to open Home'
                  : 'Used to unlock the app and confirm deleting any customer.'}
              </p>
              {(email || googleProfile?.email) && mode === 'UNLOCK' && (
                <p className="mt-1 text-xs text-[#D4A83A] truncate">
                  {email || googleProfile?.email}
                </p>
              )}
            </div>

            {/* 4 PIN Indicators */}
            <div className="mt-6 flex items-center justify-center gap-4">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className={`h-4 w-4 rounded-full border-2 transition-all ${
                    idx < pin.length
                      ? 'bg-[#D4A83A] border-[#D4A83A] scale-110'
                      : 'border-[#8E8778]/50 bg-transparent'
                  }`}
                />
              ))}
            </div>

            {error && (
              <p className="mt-4 text-center text-sm font-medium text-red-400">{error}</p>
            )}

            {/* Large Touch-Friendly Keypad */}
            <div className="mt-6 grid grid-cols-3 gap-3">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button
                  key={d}
                  type="button"
                  disabled={busy}
                  onClick={() => handleDigit(d)}
                  className="h-14 rounded-2xl bg-[#1C1C22] border border-white/8 text-xl font-bold font-mono-num text-[#F3E8D0] hover:border-[#D4A83A]/50 active:bg-[#D4A83A]/20 transition-colors"
                >
                  {d}
                </button>
              ))}

              {mode === 'UNLOCK' && biometricEnabled ? (
                <button
                  type="button"
                  onClick={handleBiometricUnlock}
                  aria-label="Biometric unlock"
                  className="h-14 rounded-2xl bg-[#1C1C22] border border-[#D4A83A]/30 flex items-center justify-center text-[#D4A83A] hover:bg-[#D4A83A]/10"
                >
                  <Fingerprint className="h-6 w-6" />
                </button>
              ) : (
                <div />
              )}

              <button
                type="button"
                disabled={busy}
                onClick={() => handleDigit('0')}
                className="h-14 rounded-2xl bg-[#1C1C22] border border-white/8 text-xl font-bold font-mono-num text-[#F3E8D0] hover:border-[#D4A83A]/50 active:bg-[#D4A83A]/20 transition-colors"
              >
                0
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={handleBackspace}
                aria-label="Backspace"
                className="h-14 rounded-2xl bg-[#1C1C22] border border-white/8 flex items-center justify-center text-[#C8BFA8] hover:text-[#F3E8D0] active:bg-white/10"
              >
                <Delete className="h-6 w-6" />
              </button>
            </div>

            {mode === 'SETUP_PIN' && onSkipToOffline && (
              <button
                type="button"
                onClick={onSkipToOffline}
                className="mt-5 w-full min-h-[44px] rounded-xl text-sm text-[#8E8778] hover:text-[#F3E8D0]"
              >
                Cancel
              </button>
            )}
          </div>
        )}
      </div>

      {/* Privacy Policy & Terms Modal */}
      {legalModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-3xl bg-[#141418] border border-[#D4A83A]/25 p-6 max-h-[82vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-5 w-5 text-[#D4A83A]" />
                <h2 className="text-lg font-bold text-[#F3E8D0]">
                  {legalModal === 'PRIVACY' ? 'Privacy Policy' : 'Terms of Use'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#8E8778] hover:bg-white/5 hover:text-[#F3E8D0]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm leading-relaxed text-[#C8BFA8]">
              {legalModal === 'PRIVACY' ? (
                <>
                  <p>
                    <strong className="text-[#F3E8D0]">Local-First Storage:</strong> All customer
                    accounts, loan schedules, payment receipts, and audit logs are stored locally on
                    your device in an isolated database.
                  </p>
                  <p>
                    <strong className="text-[#F3E8D0]">Private PIN Protection:</strong> Your 4-digit
                    Private PIN is stored only as a salted PBKDF2-SHA256 hash—never in plain text.
                  </p>
                  <p>
                    <strong className="text-[#F3E8D0]">Optional Encrypted Drive Backup:</strong> If
                    enabled, backups are encrypted with AES-256-GCM before uploading to your private
                    Google Drive app folder.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    <strong className="text-[#F3E8D0]">Ledger Record Keeping:</strong> Micro Finance
                    is a digital collection ledger designed to record customer loans and repayments.
                  </p>
                  <p>
                    <strong className="text-[#F3E8D0]">Passphrase &amp; PIN Responsibility:</strong>{' '}
                    Remember your Private PIN and backup encryption passphrase—they cannot be
                    recovered by us.
                  </p>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setLegalModal(null)}
              className="mt-6 w-full min-h-[46px] rounded-xl bg-[#D4A83A] font-semibold text-[#0C0C0E]"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
