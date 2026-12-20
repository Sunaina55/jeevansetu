import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  CircleNotch,
  Envelope,
  EnvelopeSimple,
  Eye,
  EyeSlash,
  Hospital as HospitalIcon,
  Lock,
  MapPin,
  PhoneCall,
  ShieldCheck,
  UserCheck,
  UsersThree,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import type {
  RegisteredHospitalOption,
  StaffAdminContact,
  StaffSession,
  UserLocation,
} from '../types';
import {
  fetchHospitalCities,
  fetchRegisteredHospitals,
  loginHospitalStaff,
  requestStaffPasswordReset,
} from '../services/staffAuthService';
import { JeevanSetuLogo } from '../components/JeevanSetuLogo';

const FIXED_STAFF_EMAIL = 'ksakshi2106@gmail.com';

const TEAM_SUPPORT_CONTACTS = [
  {
    name: 'Shreyasree Das',
    email: 'shreyasree.das.che24@itbhu.ac.in',
    phoneDisplay: '+91 7003211632',
    phoneHref: 'tel:+917003211632',
  },
  {
    name: 'Sakshi Kumari',
    email: 'sakshi.kumari.che24@itbhu.ac.in',
    phoneDisplay: '+91 78704 88414',
    phoneHref: 'tel:+917870488414',
  },
  {
    name: 'Sakshi',
    email: 'sakshi.student.che24@itbhu.ac.in',
    phoneDisplay: '+91 70616 42264',
    phoneHref: 'tel:+917061642264',
  },
] as const;

interface HospitalStaffLoginScreenProps {
  location: UserLocation;
  onLoginSuccess: (session: StaffSession) => void;
  onOpenRegistration: () => void;
  onBack: () => void;
  sessionNotice?: string | null;
  onDismissNotice?: () => void;
}

export function HospitalStaffLoginScreen({
  onLoginSuccess,
  onOpenRegistration,
  onBack,
  sessionNotice = null,
  onDismissNotice,
}: HospitalStaffLoginScreenProps) {
  const prefersReducedMotion = useReducedMotion();

  const [adminContact, setAdminContact] = useState<StaffAdminContact>({
    email: 'admin@jeevansetu.org',
    phone: '+91-33-4000-7388',
  });

  // Two dependent dropdowns matching Registration screen (independent of Active Location)
  const [cities, setCities] = useState<string[]>([]);
  const [isLoadingCities, setIsLoadingCities] = useState(true);
  const [selectedCity, setSelectedCity] = useState('');

  const [hospitals, setHospitals] = useState<RegisteredHospitalOption[]>([]);
  const [isLoadingHospitals, setIsLoadingHospitals] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Login form state
  const [selectedHospitalId, setSelectedHospitalId] = useState('');
  const [identifier, setIdentifier] = useState(FIXED_STAFF_EMAIL);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Forgot password modal state
  const [isForgotOpen, setIsForgotOpen] = useState(false);
  const [isTeamSupportOpen, setIsTeamSupportOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState(FIXED_STAFF_EMAIL);
  const [resetHospitalId, setResetHospitalId] = useState('');
  const [isResetSubmitting, setIsResetSubmitting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetSuccess, setResetSuccess] = useState<string | null>(null);

  // Close modals on Escape key press
  useEffect(() => {
    if (!isTeamSupportOpen && !isForgotOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (isTeamSupportOpen) setIsTeamSupportOpen(false);
        if (isForgotOpen) setIsForgotOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isTeamSupportOpen, isForgotOpen]);

  // 1. Fetch distinct cities from DynamoDB JeevanSetu_Hospitals on mount
  useEffect(() => {
    let cancelled = false;
    setIsLoadingCities(true);
    setLoadError(null);
    fetchHospitalCities()
      .then((list) => {
        if (!cancelled) setCities(list);
      })
      .catch((err) => {
        if (!cancelled) {
          setCities([]);
          setLoadError(
            err instanceof Error ? err.message : 'Unable to load cities from database.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingCities(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // 2. Fetch hospitals matching the selected city from DynamoDB
  useEffect(() => {
    if (!selectedCity) {
      setHospitals([]);
      setSelectedHospitalId('');
      setIsLoadingHospitals(false);
      return;
    }

    let cancelled = false;
    setIsLoadingHospitals(true);
    setLoadError(null);
    setSelectedHospitalId('');
    fetchRegisteredHospitals({ city: selectedCity })
      .then((res) => {
        if (!cancelled) setHospitals(res.hospitals);
      })
      .catch((err) => {
        if (!cancelled) {
          setHospitals([]);
          setLoadError(
            err instanceof Error
              ? err.message
              : 'Unable to load hospitals for the selected city.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingHospitals(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedCity]);

  const selectedHospital = hospitals.find((h) => h.hospitalId === selectedHospitalId) || null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    setErrorMessage(null);
    if (onDismissNotice) onDismissNotice();

    if (!selectedCity) {
      setErrorMessage('Please select a city.');
      return;
    }
    if (!selectedHospital) {
      setErrorMessage('Please select your hospital name.');
      return;
    }
    if (!identifier.trim()) {
      setErrorMessage('Please enter your staff email.');
      return;
    }
    if (!password) {
      setErrorMessage('Please enter your password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const session = await loginHospitalStaff({
        hospitalId: selectedHospital.hospitalId,
        hospitalName: selectedHospital.hospitalName,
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

  return (
    <div className="staff-portal-theme bg-jeevan-atmosphere min-h-full">
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#0B2545]/12 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#134074] transition hover:border-[#1F8A7E]/40 hover:bg-[#F4FAF9] hover:text-[#0B2545] dark:border-[#004D74] dark:bg-[#022B42] dark:text-[#E8F5FA] dark:hover:border-[#006DA4] dark:hover:bg-[#003554] dark:hover:text-white cursor-pointer"
          >
            <ArrowLeft weight="bold" className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back</span>
          </button>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#1F8A7E]/25 bg-[#F4FAF9] px-3 py-1 text-xs font-semibold text-[#0F766E] dark:border-[#004D74] dark:bg-[#022B42] dark:text-[#E8F5FA]">
            <ShieldCheck weight="fill" className="h-3.5 w-3.5 dark:text-[#47C2AE]" aria-hidden="true" />
            <span>Protected Hospital Desk</span>
          </span>
        </div>

        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          className="grid overflow-hidden rounded-[28px] border border-[#DCE7F2] bg-white shadow-[0_20px_50px_-18px_rgba(11,37,69,0.22)] dark:border-[rgba(0,109,164,0.35)] dark:bg-transparent dark:shadow-[0_20px_50px_-16px_rgba(0,0,0,0.55)] lg:grid-cols-12"
        >
          {/* Left Institutional Security Panel */}
          <aside className="staff-left-aside flex flex-col justify-between bg-gradient-to-br from-[#0B2545] via-[#134074] to-[#176B63] p-6 text-white sm:p-8 lg:col-span-5">
            <div>
              <JeevanSetuLogo size="sm" variant="on-dark" />

              <span className="mt-6 inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 text-xs font-medium text-[#B8F2E6]">
                <Lock weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
                Authorized Personnel Only
              </span>

              <h1 className="font-garamond mt-4 text-[1.95rem] text-white sm:text-[2.25rem]">
                Hospital Staff Authentication
              </h1>
              <p className="mt-2.5 text-sm leading-relaxed text-white/80">
                Sign in with your verified hospital credentials to access the Bed Lock Verification
                &amp; Live Capacity Desk for your assigned facility.
              </p>

              <div className="mt-6 space-y-3 border-t border-white/15 pt-5 text-xs text-white/85">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck weight="fill" className="mt-0.5 h-4 w-4 shrink-0 text-[#7CE3D3]" />
                  <p>
                    Server-verified institutional binding ensures staff can only view and update
                    their own hospital&apos;s bed availability and patient holds.
                  </p>
                </div>
                <div className="flex items-start gap-2.5">
                  <UserCheck weight="fill" className="mt-0.5 h-4 w-4 shrink-0 text-[#7CE3D3]" />
                  <p>
                    Encrypted HttpOnly sessions automatically expire after 8 hours to protect shared
                    reception terminals.
                  </p>
                </div>
              </div>
            </div>

            {/* Register Staff Account CTA */}
            <div className="staff-left-cta-box mt-8 space-y-3 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-xs">
              <p className="text-xs leading-relaxed text-white/85">
                Authorized staff for an existing hospital in the JeevanSetu directory can create
                their login credentials here.
              </p>
              <button
                type="button"
                onClick={onOpenRegistration}
                className="staff-left-register-btn inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-bold text-[#0B2545] shadow-sm transition hover:bg-[#E7F5F2] cursor-pointer"
              >
                <UserCheck weight="fill" className="h-4 w-4 text-[#1F8A7E] dark:text-[#47C2AE]" aria-hidden="true" />
                <span>Register Staff Account</span>
              </button>
              <div className="border-t border-white/15 pt-2.5">
                <p className="text-[11px] font-medium text-white/75 dark:text-[#A9C9DC]">
                  Any doubts?
                </p>
                <button
                  type="button"
                  onClick={() => setIsTeamSupportOpen(true)}
                  className="group mt-0.5 inline-flex items-center gap-1.5 text-xs font-bold text-[#7CE0D3] transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7CE0D3] rounded cursor-pointer"
                >
                  <span>Contact Team Support</span>
                  <ArrowRight
                    weight="bold"
                    className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </button>
              </div>
            </div>
          </aside>

          {/* Right Login Form Panel */}
          <section className="staff-right-panel p-6 sm:p-8 lg:col-span-7">
            <div>
              <h2 className="font-garamond text-[1.75rem] text-[#0B2545] dark:text-white sm:text-[1.95rem]">
                Staff Portal Sign In
              </h2>
              <p className="mt-1 text-xs text-[#627D98] dark:text-[#A9C9DC] sm:text-sm">
                Select your city and hospital, then enter your password to sign in.
              </p>
            </div>

            {sessionNotice && (
              <div
                role="status"
                className="mt-5 flex items-start justify-between gap-2 rounded-2xl border border-[#1F8A7E]/30 bg-[#F4FAF9] px-4 py-3 text-xs font-medium text-[#0F766E] dark:border-[#2E8B7D]/50 dark:bg-[#032030]/80 dark:text-[#56C7B8] sm:text-sm"
              >
                <div className="flex items-start gap-2">
                  <CheckCircle weight="fill" className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{sessionNotice}</span>
                </div>
                {onDismissNotice && (
                  <button
                    type="button"
                    onClick={onDismissNotice}
                    aria-label="Dismiss notice"
                    className="rounded-full p-0.5 hover:bg-[#1F8A7E]/10 dark:hover:bg-[#003554] cursor-pointer"
                  >
                    <X weight="bold" className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}

            {(errorMessage || loadError) && (
              <div
                role="alert"
                className="mt-5 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-500/40 dark:bg-red-950/60 dark:text-red-200 sm:text-sm"
              >
                <WarningCircle weight="fill" className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMessage || loadError}</span>
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4" noValidate>
              {/* Dropdown 1: SELECT CITY */}
              <div>
                <label
                  htmlFor="login-city-dropdown"
                  className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#334E68] dark:text-[#8CB8CE]"
                >
                  <MapPin weight="fill" className="h-3.5 w-3.5 text-[#1F8A7E] dark:text-[#47C2AE]" aria-hidden="true" />
                  Select City
                </label>
                <select
                  id="login-city-dropdown"
                  value={selectedCity}
                  onChange={(e) => {
                    setSelectedCity(e.target.value);
                    setSelectedHospitalId('');
                    setErrorMessage(null);
                  }}
                  disabled={isLoadingCities || isSubmitting}
                  required
                  className="staff-input w-full rounded-2xl border border-[#BCCCDC] bg-[#F8FBFE] px-4 py-3 text-sm font-medium text-[#0B2545] transition focus:border-[#1F8A7E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25 disabled:opacity-60"
                >
                  <option value="">
                    {isLoadingCities
                      ? 'Loading cities from database…'
                      : cities.length === 0
                      ? 'No cities found in database'
                      : 'Select a city'}
                  </option>
                  {cities.map((city) => (
                    <option key={city} value={city}>
                      {city}
                    </option>
                  ))}
                </select>
              </div>

              {/* Dropdown 2: SELECT HOSPITAL NAME */}
              <div>
                <label
                  htmlFor="staff-login-hospital"
                  className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#334E68] dark:text-[#8CB8CE]"
                >
                  <HospitalIcon weight="fill" className="h-3.5 w-3.5 text-[#1F8A7E] dark:text-[#47C2AE]" aria-hidden="true" />
                  Select Hospital Name
                </label>
                <select
                  id="staff-login-hospital"
                  value={selectedHospitalId}
                  onChange={(e) => {
                    setSelectedHospitalId(e.target.value);
                    setErrorMessage(null);
                  }}
                  disabled={!selectedCity || isLoadingHospitals || isSubmitting}
                  required
                  className="staff-input w-full rounded-2xl border border-[#BCCCDC] bg-[#F8FBFE] px-4 py-3 text-sm font-medium text-[#0B2545] transition focus:border-[#1F8A7E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25 disabled:opacity-60"
                >
                  <option value="">
                    {!selectedCity
                      ? 'Select a city first'
                      : isLoadingHospitals
                      ? `Loading hospitals in ${selectedCity}…`
                      : hospitals.length === 0
                      ? 'No hospitals found in this city.'
                      : 'Select your hospital'}
                  </option>
                  {hospitals.map((h) => (
                    <option key={h.hospitalId} value={h.hospitalId}>
                      {h.hospitalName}
                    </option>
                  ))}
                </select>
              </div>

              {/* Fixed Staff Email */}
              <div>
                <label
                  htmlFor="staff-login-identifier"
                  className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#334E68] dark:text-[#8CB8CE]"
                >
                  <Envelope weight="fill" className="h-3.5 w-3.5 text-[#1F8A7E] dark:text-[#47C2AE]" aria-hidden="true" />
                  Staff Email
                </label>
                <input
                  id="staff-login-identifier"
                  type="email"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    setErrorMessage(null);
                  }}
                  disabled={isSubmitting}
                  required
                  className="staff-input w-full rounded-2xl border border-[#BCCCDC] bg-[#EEF4FA] px-4 py-3 text-sm font-medium text-[#0B2545] transition focus:border-[#1F8A7E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25 disabled:opacity-60"
                />
              </div>

              {/* Password with Show/Hide toggle */}
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="staff-login-password"
                    className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#334E68] dark:text-[#8CB8CE]"
                  >
                    <Lock weight="fill" className="h-3.5 w-3.5 text-[#1F8A7E] dark:text-[#47C2AE]" aria-hidden="true" />
                    Password
                  </label>

                  <button
                    type="button"
                    onClick={() => {
                      setResetEmail(identifier.includes('@') ? identifier.trim() : FIXED_STAFF_EMAIL);
                      setResetHospitalId(selectedHospital?.hospitalId || '');
                      setResetError(null);
                      setResetSuccess(null);
                      setIsForgotOpen(true);
                    }}
                    className="text-xs font-semibold text-[#1F8A7E] hover:text-[#0F766E] hover:underline dark:text-[#56C7B8] dark:hover:text-[#7CE0D3] cursor-pointer"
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
                    className="staff-input w-full rounded-2xl border border-[#BCCCDC] bg-[#F8FBFE] py-3 pl-4 pr-12 text-sm font-medium text-[#0B2545] placeholder:text-[#829AB1] transition focus:border-[#1F8A7E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25 disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-[#486581] transition hover:bg-[#E7F5F2] hover:text-[#0F766E] dark:text-[#8CB8CE] dark:hover:bg-[#003554] dark:hover:text-white cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeSlash weight="fill" className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye weight="fill" className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting || isLoadingCities || isLoadingHospitals}
                className="staff-primary-cta mt-2 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0B2545] via-[#134074] to-[#1F8A7E] px-6 py-3 text-sm font-semibold text-white shadow-[0_12px_28px_-10px_rgba(11,37,69,0.5)] transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] focus-visible:ring-offset-2 cursor-pointer disabled:opacity-65 disabled:cursor-not-allowed"
              >
                {isSubmitting ? (
                  <>
                    <CircleNotch weight="bold" className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Verifying Credentials…</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck weight="fill" className="h-4 w-4" aria-hidden="true" />
                    <span>Login to Hospital Staff Desk</span>
                  </>
                )}
              </button>
            </form>

            <div className="mt-5 border-t border-[#EDF3F8] pt-4 text-center text-xs text-[#627D98] dark:border-[rgba(0,109,164,0.28)] dark:text-[#A9C9DC]">
              <button
                type="button"
                onClick={onOpenRegistration}
                className="font-semibold text-[#0F766E] hover:underline dark:text-[#56C7B8] dark:hover:text-[#7CE0D3] cursor-pointer"
              >
                Need credentials? Register Staff Account
              </button>
            </div>
          </section>
        </motion.div>
      </main>

      {/* Team Support Modal */}
      <AnimatePresence>
        {isTeamSupportOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="team-support-title"
          >
            <motion.div
              aria-hidden="true"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsTeamSupportOpen(false)}
              className="fixed inset-0 bg-[#0B2545]/55 backdrop-blur-xs dark:bg-[#02121D]/78"
            />

            <motion.div
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.2 }}
              className="relative z-10 w-full max-w-lg rounded-[28px] border border-[#DCE7F2] bg-white p-6 shadow-2xl dark:border-[rgba(0,109,164,0.45)] dark:bg-[linear-gradient(160deg,rgba(2,43,66,0.95)_0%,rgba(0,53,84,0.95)_100%)] dark:backdrop-blur-md sm:p-7"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#134074]/10 text-[#1F8A7E] dark:border dark:border-[#004D74] dark:bg-[#032030] dark:text-[#47C2AE]">
                    <UsersThree weight="fill" className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h3
                      id="team-support-title"
                      className="font-garamond-semibold text-[1.45rem] text-[#0B2545] dark:text-white"
                    >
                      JeevanSetu Team Support
                    </h3>
                    <p className="mt-0.5 text-xs text-[#486581] dark:text-[#A9C9DC]">
                      Reach out directly to any team member for onboarding or portal assistance.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setIsTeamSupportOpen(false)}
                  aria-label="Close team support modal"
                  className="rounded-full p-1.5 text-[#486581] transition hover:bg-[#F4F8FB] hover:text-[#0B2545] dark:text-[#A9C9DC] dark:hover:bg-[#003554] dark:hover:text-white cursor-pointer"
                >
                  <X weight="bold" className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-5 space-y-3">
                {TEAM_SUPPORT_CONTACTS.map((member) => (
                  <div
                    key={member.email}
                    className="rounded-2xl border border-[#DCE7F2] bg-[#F8FBFE] p-4 transition dark:border-[#004D74] dark:bg-[#032030] dark:hover:border-[#006DA4]"
                  >
                    <p className="text-sm font-bold text-[#0B2545] dark:text-white">
                      {member.name}
                    </p>

                    <div className="mt-2.5 flex flex-col gap-2">
                      <a
                        href={`mailto:${member.email}`}
                        className="inline-flex min-w-0 items-center gap-2 rounded-xl border border-[#DCE7F2] bg-white px-3 py-2 text-xs font-medium text-[#134074] transition hover:border-[#1F8A7E]/50 hover:bg-[#F4FAF9] dark:border-[#004D74] dark:bg-[#022B42]/70 dark:text-[#A9C9DC] dark:hover:border-[#006DA4] dark:hover:bg-[#003554] dark:hover:text-white"
                      >
                        <EnvelopeSimple
                          weight="fill"
                          className="h-4 w-4 shrink-0 text-[#1F8A7E] dark:text-[#47C2AE]"
                          aria-hidden="true"
                        />
                        <span className="truncate">{member.email}</span>
                      </a>

                      <a
                        href={member.phoneHref}
                        className="inline-flex min-w-0 items-center gap-2 rounded-xl border border-[#DCE7F2] bg-white px-3 py-2 text-xs font-medium text-[#134074] transition hover:border-[#1F8A7E]/50 hover:bg-[#F4FAF9] dark:border-[#004D74] dark:bg-[#022B42]/70 dark:text-[#A9C9DC] dark:hover:border-[#006DA4] dark:hover:bg-[#003554] dark:hover:text-white"
                      >
                        <PhoneCall
                          weight="fill"
                          className="h-4 w-4 shrink-0 text-[#1F8A7E] dark:text-[#47C2AE]"
                          aria-hidden="true"
                        />
                        <span>{member.phoneDisplay}</span>
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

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
              className="fixed inset-0 bg-[#0B2545]/50 backdrop-blur-xs dark:bg-[#02121D]/75"
            />

            <motion.div
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.2 }}
              className="staff-right-panel relative z-10 w-full max-w-md rounded-[28px] border border-[#DCE7F2] bg-white p-6 shadow-2xl dark:border-[rgba(0,109,164,0.38)] dark:bg-[#022B42]"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3
                    id="forgot-password-title"
                    className="font-display text-lg font-bold text-[#0B2545] dark:text-white"
                  >
                    Admin-Assisted Password Reset
                  </h3>
                  <p className="mt-1 text-xs text-[#627D98] dark:text-[#A9C9DC]">
                    For hospital security, password resets are verified by JeevanSetu
                    Administration.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsForgotOpen(false)}
                  aria-label="Close password reset dialog"
                  className="rounded-full p-1.5 text-[#486581] hover:bg-[#F4F8FB] hover:text-[#0B2545] dark:text-[#8CB8CE] dark:hover:bg-[#003554] dark:hover:text-white cursor-pointer"
                >
                  <X weight="bold" className="h-4 w-4" />
                </button>
              </div>

              {resetSuccess ? (
                <div className="mt-5 space-y-4">
                  <div className="flex items-start gap-2 rounded-2xl border border-[#1F8A7E]/30 bg-[#F4FAF9] p-4 text-xs leading-relaxed text-[#0F766E] dark:border-[#2E8B7D]/50 dark:bg-[#032030]/80 dark:text-[#56C7B8]">
                    <CheckCircle weight="fill" className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{resetSuccess}</span>
                  </div>
                  <div className="rounded-2xl border border-[#DCE7F2] bg-[#F8FBFE] p-3.5 text-xs text-[#334E68] dark:border-[#004D74] dark:bg-[#032030] dark:text-[#A9C9DC]">
                    <p className="font-bold text-[#0B2545] dark:text-white">24/7 Administration Helpline</p>
                    <p className="mt-1">Email: {adminContact.email}</p>
                    <p>Phone: {adminContact.phone}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsForgotOpen(false)}
                    className="staff-primary-cta w-full rounded-full bg-[#0B2545] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#134074] cursor-pointer"
                  >
                    Return to Login
                  </button>
                </div>
              ) : (
                <form onSubmit={(e) => void handleForgotSubmit(e)} className="mt-5 space-y-3.5">
                  {resetError && (
                    <div
                      role="alert"
                      className="rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-500/40 dark:bg-red-950/60 dark:text-red-200"
                    >
                      {resetError}
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="reset-staff-email"
                      className="mb-1 block text-xs font-bold text-[#334E68] dark:text-[#8CB8CE]"
                    >
                      Registered Staff Email
                    </label>
                    <input
                      id="reset-staff-email"
                      type="email"
                      required
                      placeholder="ksakshi2106@gmail.com"
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      className="staff-input w-full rounded-2xl border border-[#BCCCDC] bg-[#F8FBFE] px-3.5 py-2.5 text-sm text-[#0B2545] focus:border-[#1F8A7E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="reset-unique-hospital-id"
                      className="mb-1 block text-xs font-bold text-[#334E68] dark:text-[#8CB8CE]"
                    >
                      Hospital ID (Optional)
                    </label>
                    <input
                      id="reset-unique-hospital-id"
                      type="text"
                      placeholder="Optional"
                      value={resetHospitalId}
                      onChange={(e) => setResetHospitalId(e.target.value)}
                      className="staff-input w-full rounded-2xl border border-[#BCCCDC] bg-[#F8FBFE] px-3.5 py-2.5 font-mono text-sm text-[#0B2545] focus:border-[#1F8A7E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setIsForgotOpen(false)}
                      className="rounded-full border border-[#BCCCDC] px-4 py-2 text-xs font-semibold text-[#334E68] hover:bg-[#F4F8FB] dark:border-[#004D74] dark:bg-[#022B42] dark:text-[#E8F5FA] dark:hover:bg-[#003554] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isResetSubmitting}
                      className="staff-primary-cta inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#0B2545] to-[#1F8A7E] px-5 py-2 text-xs font-semibold text-white hover:brightness-105 cursor-pointer disabled:opacity-60"
                    >
                      {isResetSubmitting && <CircleNotch weight="bold" className="h-3.5 w-3.5 animate-spin" />}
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
