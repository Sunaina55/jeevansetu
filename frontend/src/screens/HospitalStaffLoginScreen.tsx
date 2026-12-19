import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import type { RegisteredHospitalOption, StaffAdminContact, StaffSession } from '../types';
import {
  fetchRegisteredHospitals,
  loginHospitalStaff,
  requestStaffPasswordReset,
} from '../services/staffAuthService';
import { JeevanSetuLogo } from '../components/JeevanSetuLogo';

interface HospitalStaffLoginScreenProps {
  onLoginSuccess: (session: StaffSession) => void;
  onOpenRegistration: () => void;
  onOpenAdminPortal: () => void;
  onBack: () => void;
  sessionNotice?: string | null;
  onDismissNotice?: () => void;
}

export function HospitalStaffLoginScreen({
  onLoginSuccess,
  onOpenRegistration,
  onOpenAdminPortal,
  onBack,
  sessionNotice = null,
  onDismissNotice,
}: HospitalStaffLoginScreenProps) {
  const prefersReducedMotion = useReducedMotion();

  const [hospitals, setHospitals] = useState<RegisteredHospitalOption[]>([]);
  const [adminContact, setAdminContact] = useState<StaffAdminContact>({
    email: 'admin@jeevansetu.org',
    phone: '+91-33-4000-7388',
  });
  const [registrationNotice, setRegistrationNotice] = useState(
    'Only pre-registered hospitals and authorized staff can access this portal. Contact JeevanSetu Administration to onboard a new facility.'
  );
  const [isLoadingHospitals, setIsLoadingHospitals] = useState(true);

  // Login form state
  const [hospitalId, setHospitalId] = useState('');
  const [uniqueHospitalId, setUniqueHospitalId] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Forgot password modal state
  const [isForgotOpen, setIsForgotOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetHospitalId, setResetHospitalId] = useState('');
  const [isResetSubmitting, setIsResetSubmitting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetSuccess, setResetSuccess] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadHospitals() {
      setIsLoadingHospitals(true);
      try {
        const res = await fetchRegisteredHospitals();
        if (cancelled) return;
        setHospitals(res.hospitals);
        setRegistrationNotice(res.registrationNotice);
        setAdminContact(res.adminContact);
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(
            err instanceof Error
              ? err.message
              : 'Unable to load the registered hospitals directory.'
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoadingHospitals(false);
        }
      }
    }

    void loadHospitals();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    setErrorMessage(null);
    if (onDismissNotice) onDismissNotice();

    if (!hospitalId) {
      setErrorMessage('Please select your registered hospital.');
      return;
    }
    if (!uniqueHospitalId.trim()) {
      setErrorMessage('Please enter your assigned Unique Hospital ID.');
      return;
    }
    if (!identifier.trim()) {
      setErrorMessage('Please enter your staff email or username.');
      return;
    }
    if (!password) {
      setErrorMessage('Please enter your password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const session = await loginHospitalStaff({
        hospitalId,
        uniqueHospitalId: uniqueHospitalId.trim().toUpperCase(),
        identifier: identifier.trim(),
        password,
      });
      setPassword('');
      onLoginSuccess(session);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Unable to verify your credentials. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isResetSubmitting) return;

    setResetError(null);
    setResetSuccess(null);

    if (!resetEmail.trim() || !resetEmail.includes('@')) {
      setResetError('Please enter a valid registered staff email address.');
      return;
    }

    setIsResetSubmitting(true);
    try {
      const res = await requestStaffPasswordReset({
        email: resetEmail.trim(),
        uniqueHospitalId: resetHospitalId.trim().toUpperCase(),
      });
      setResetSuccess(res.message);
      setAdminContact(res.adminContact);
    } catch (err) {
      setResetError(
        err instanceof Error ? err.message : 'Unable to submit password reset request.'
      );
    } finally {
      setIsResetSubmitting(false);
    }
  };

  const selectedHospital = hospitals.find((h) => h.hospitalId === hospitalId);

  return (
    <div className="bg-jeevan-atmosphere min-h-full">
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#0B2545]/12 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#134074] transition hover:border-[#1F8A7E]/40 hover:bg-[#F4FAF9] hover:text-[#0B2545] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back</span>
          </button>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#1F8A7E]/25 bg-[#F4FAF9] px-3 py-1 text-xs font-semibold text-[#0F766E]">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Protected Hospital Desk</span>
          </span>
        </div>

        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          className="grid overflow-hidden rounded-[28px] border border-[#DCE7F2] bg-white shadow-[0_20px_50px_-18px_rgba(11,37,69,0.22)] lg:grid-cols-12"
        >
          {/* Left Institutional Security Panel */}
          <aside className="flex flex-col justify-between bg-gradient-to-br from-[#0B2545] via-[#134074] to-[#176B63] p-6 text-white sm:p-8 lg:col-span-5">
            <div>
              <div className="inline-flex rounded-2xl bg-white/95 px-3 py-2 shadow-sm">
                <JeevanSetuLogo size="sm" />
              </div>

              <span className="mt-6 inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 text-xs font-medium text-[#B8F2E6]">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Authorized Personnel Only
              </span>

              <h1 className="font-display mt-4 text-2xl font-bold tracking-tight sm:text-3xl">
                Hospital Staff Authentication
              </h1>
              <p className="mt-2.5 text-sm leading-relaxed text-white/80">
                Sign in with your verified hospital credentials to access the Bed Lock Verification
                &amp; Live Capacity Desk for your assigned facility.
              </p>

              <div className="mt-6 space-y-3 border-t border-white/15 pt-5 text-xs text-white/85">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#7CE3D3]" />
                  <p>
                    Server-verified institutional binding ensures staff can only view and update
                    their own hospital&apos;s bed availability and patient holds.
                  </p>
                </div>
                <div className="flex items-start gap-2.5">
                  <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#7CE3D3]" />
                  <p>
                    Encrypted HttpOnly sessions automatically expire after 8 hours to protect shared
                    reception terminals.
                  </p>
                </div>
              </div>
            </div>

            {/* New Hospital Registration CTA */}
            <div className="mt-8 space-y-3 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-xs">
              <p className="text-xs font-bold uppercase tracking-wider text-[#B8F2E6]">
                New Hospital Onboarding
              </p>
              <p className="text-xs leading-relaxed text-white/85">{registrationNotice}</p>
              <button
                type="button"
                onClick={onOpenRegistration}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-bold text-[#0B2545] shadow-sm transition hover:bg-[#E7F5F2] cursor-pointer"
              >
                <Building2 className="h-4 w-4 text-[#1F8A7E]" aria-hidden="true" />
                <span>Register Your Hospital</span>
              </button>
              <div className="space-y-1 pt-1 text-[11px] text-white/85">
                <p className="flex items-center gap-1.5">
                  <Mail className="h-3 w-3 text-[#7CE3D3]" aria-hidden="true" />
                  <span>{adminContact.email}</span>
                </p>
                <p className="flex items-center gap-1.5">
                  <Phone className="h-3 w-3 text-[#7CE3D3]" aria-hidden="true" />
                  <span>{adminContact.phone}</span>
                </p>
              </div>
            </div>
          </aside>

          {/* Right Login Form Panel */}
          <section className="p-6 sm:p-8 lg:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-xl font-bold text-[#0B2545] sm:text-2xl">
                  Staff Portal Sign In
                </h2>
                <p className="mt-1 text-xs text-[#627D98] sm:text-sm">
                  All four credentials are verified together before access is granted.
                </p>
              </div>
            </div>

            {sessionNotice && (
              <div
                role="status"
                className="mt-5 flex items-start justify-between gap-2 rounded-2xl border border-[#1F8A7E]/30 bg-[#F4FAF9] px-4 py-3 text-xs font-medium text-[#0F766E] sm:text-sm"
              >
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{sessionNotice}</span>
                </div>
                {onDismissNotice && (
                  <button
                    type="button"
                    onClick={onDismissNotice}
                    aria-label="Dismiss notice"
                    className="rounded-full p-0.5 hover:bg-[#1F8A7E]/10 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="mt-5 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 sm:text-sm"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4" noValidate>
              {/* Hospital Name Select */}
              <div>
                <label
                  htmlFor="staff-login-hospital"
                  className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#334E68]"
                >
                  <Building2 className="h-3.5 w-3.5 text-[#1F8A7E]" aria-hidden="true" />
                  Hospital Name
                </label>
                <select
                  id="staff-login-hospital"
                  value={hospitalId}
                  onChange={(e) => {
                    setHospitalId(e.target.value);
                    setErrorMessage(null);
                  }}
                  disabled={isLoadingHospitals || isSubmitting}
                  required
                  className="w-full rounded-2xl border border-[#BCCCDC] bg-[#F8FBFE] px-4 py-3 text-sm font-medium text-[#0B2545] transition focus:border-[#1F8A7E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25 disabled:opacity-60"
                >
                  <option value="">
                    {isLoadingHospitals
                      ? 'Loading registered hospitals…'
                      : 'Select your registered hospital'}
                  </option>
                  {hospitals.map((h) => (
                    <option key={h.hospitalId} value={h.hospitalId}>
                      {h.hospitalName}
                    </option>
                  ))}
                </select>
                {selectedHospital?.address && (
                  <p className="mt-1.5 text-[11px] text-[#627D98]">{selectedHospital.address}</p>
                )}
              </div>

              {/* Unique Hospital ID */}
              <div>
                <label
                  htmlFor="staff-login-unique-id"
                  className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#334E68]"
                >
                  <KeyRound className="h-3.5 w-3.5 text-[#1F8A7E]" aria-hidden="true" />
                  Unique Hospital ID
                </label>
                <input
                  id="staff-login-unique-id"
                  type="text"
                  autoComplete="off"
                  placeholder="e.g. JS-HOSP-SSKM-001"
                  value={uniqueHospitalId}
                  onChange={(e) => {
                    setUniqueHospitalId(e.target.value.toUpperCase());
                    setErrorMessage(null);
                  }}
                  disabled={isSubmitting}
                  required
                  className="w-full rounded-2xl border border-[#BCCCDC] bg-[#F8FBFE] px-4 py-3 font-mono text-sm font-semibold tracking-wide text-[#0B2545] placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-[#829AB1] transition focus:border-[#1F8A7E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25 disabled:opacity-60"
                />
              </div>

              {/* Staff Email / Username */}
              <div>
                <label
                  htmlFor="staff-login-identifier"
                  className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#334E68]"
                >
                  <Mail className="h-3.5 w-3.5 text-[#1F8A7E]" aria-hidden="true" />
                  Staff Email / Username
                </label>
                <input
                  id="staff-login-identifier"
                  type="text"
                  autoComplete="username"
                  placeholder="desk@hospital.jeevansetu.in"
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    setErrorMessage(null);
                  }}
                  disabled={isSubmitting}
                  required
                  className="w-full rounded-2xl border border-[#BCCCDC] bg-[#F8FBFE] px-4 py-3 text-sm font-medium text-[#0B2545] placeholder:text-[#829AB1] transition focus:border-[#1F8A7E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25 disabled:opacity-60"
                />
              </div>

              {/* Password with Show/Hide toggle */}
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="staff-login-password"
                    className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#334E68]"
                  >
                    <Lock className="h-3.5 w-3.5 text-[#1F8A7E]" aria-hidden="true" />
                    Password
                  </label>

                  <button
                    type="button"
                    onClick={() => {
                      setResetEmail(identifier.includes('@') ? identifier.trim() : '');
                      setResetHospitalId(uniqueHospitalId.trim().toUpperCase());
                      setResetError(null);
                      setResetSuccess(null);
                      setIsForgotOpen(true);
                    }}
                    className="text-xs font-semibold text-[#1F8A7E] hover:text-[#0F766E] hover:underline cursor-pointer"
                  >
                    Forgot Password?
                  </button>
                </div>

                <div className="relative">
                  <input
                    id="staff-login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter your staff password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setErrorMessage(null);
                    }}
                    disabled={isSubmitting}
                    required
                    className="w-full rounded-2xl border border-[#BCCCDC] bg-[#F8FBFE] py-3 pl-4 pr-12 text-sm font-medium text-[#0B2545] placeholder:text-[#829AB1] transition focus:border-[#1F8A7E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25 disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-[#486581] transition hover:bg-[#E7F5F2] hover:text-[#0F766E] cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting || isLoadingHospitals}
                className="mt-2 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0B2545] via-[#134074] to-[#1F8A7E] px-6 py-3 text-sm font-semibold text-white shadow-[0_12px_28px_-10px_rgba(11,37,69,0.5)] transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] focus-visible:ring-offset-2 cursor-pointer disabled:opacity-65 disabled:cursor-not-allowed"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Verifying Credentials…</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    <span>Login to Hospital Staff Desk</span>
                  </>
                )}
              </button>
            </form>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#EDF3F8] pt-4 text-xs text-[#627D98]">
              <button
                type="button"
                onClick={onOpenRegistration}
                className="font-semibold text-[#0F766E] hover:underline cursor-pointer"
              >
                New facility? Register Your Hospital
              </button>
              <button
                type="button"
                onClick={onOpenAdminPortal}
                className="font-semibold text-[#134074] hover:underline cursor-pointer"
              >
                JeevanSetu Admin Portal
              </button>
            </div>
          </section>
        </motion.div>
      </main>

      {/* Forgot Password Modal */}
      <AnimatePresence>
        {isForgotOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="forgot-password-title"
          >
            <motion.div
              aria-hidden="true"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsForgotOpen(false)}
              className="fixed inset-0 bg-[#0B2545]/50 backdrop-blur-xs"
            />

            <motion.div
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.2 }}
              className="relative z-10 w-full max-w-md rounded-[28px] border border-[#DCE7F2] bg-white p-6 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3
                    id="forgot-password-title"
                    className="font-display text-lg font-bold text-[#0B2545]"
                  >
                    Admin-Assisted Password Reset
                  </h3>
                  <p className="mt-1 text-xs text-[#627D98]">
                    For hospital security, password resets are verified by JeevanSetu
                    Administration.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsForgotOpen(false)}
                  aria-label="Close password reset dialog"
                  className="rounded-full p-1.5 text-[#486581] hover:bg-[#F4F8FB] hover:text-[#0B2545] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {resetSuccess ? (
                <div className="mt-5 space-y-4">
                  <div className="flex items-start gap-2 rounded-2xl border border-[#1F8A7E]/30 bg-[#F4FAF9] p-4 text-xs leading-relaxed text-[#0F766E]">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{resetSuccess}</span>
                  </div>
                  <div className="rounded-2xl border border-[#DCE7F2] bg-[#F8FBFE] p-3.5 text-xs text-[#334E68]">
                    <p className="font-bold text-[#0B2545]">24/7 Administration Helpline</p>
                    <p className="mt-1">Email: {adminContact.email}</p>
                    <p>Phone: {adminContact.phone}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsForgotOpen(false)}
                    className="w-full rounded-full bg-[#0B2545] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#134074] cursor-pointer"
                  >
                    Return to Login
                  </button>
                </div>
              ) : (
                <form onSubmit={(e) => void handleForgotSubmit(e)} className="mt-5 space-y-3.5">
                  {resetError && (
                    <div
                      role="alert"
                      className="rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                    >
                      {resetError}
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="reset-staff-email"
                      className="mb-1 block text-xs font-bold text-[#334E68]"
                    >
                      Registered Staff Email
                    </label>
                    <input
                      id="reset-staff-email"
                      type="email"
                      required
                      placeholder="desk@hospital.jeevansetu.in"
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      className="w-full rounded-2xl border border-[#BCCCDC] bg-[#F8FBFE] px-3.5 py-2.5 text-sm text-[#0B2545] focus:border-[#1F8A7E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="reset-unique-hospital-id"
                      className="mb-1 block text-xs font-bold text-[#334E68]"
                    >
                      Unique Hospital ID (Optional)
                    </label>
                    <input
                      id="reset-unique-hospital-id"
                      type="text"
                      placeholder="e.g. JS-HOSP-SSKM-001"
                      value={resetHospitalId}
                      onChange={(e) => setResetHospitalId(e.target.value.toUpperCase())}
                      className="w-full rounded-2xl border border-[#BCCCDC] bg-[#F8FBFE] px-3.5 py-2.5 font-mono text-sm text-[#0B2545] focus:border-[#1F8A7E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setIsForgotOpen(false)}
                      className="rounded-full border border-[#BCCCDC] px-4 py-2 text-xs font-semibold text-[#334E68] hover:bg-[#F4F8FB] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isResetSubmitting}
                      className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#0B2545] to-[#1F8A7E] px-5 py-2 text-xs font-semibold text-white hover:brightness-105 cursor-pointer disabled:opacity-60"
                    >
                      {isResetSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <span>Request Reset</span>
                    </button>
                  </div>
                </form>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
