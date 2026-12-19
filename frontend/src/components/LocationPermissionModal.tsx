import { useEffect, useId, useState, type FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Info,
  Loader2,
  MapPin,
  Navigation,
  Search,
  ShieldCheck,
  Slash,
  X,
} from 'lucide-react';
import type { LocationAccuracy, LocationChoice, UserLocation } from '../types';
import {
  buildManualLocation,
  buildSelectedPlaceLocation,
  LocationError,
  QUICK_CITY_PRESETS,
  requestBrowserLocation,
  searchIndianPlaces,
  supportsBackgroundGeolocation,
  type PlaceSuggestion,
} from '../services/locationService';

interface LocationPermissionModalProps {
  isOpen: boolean;
  onComplete: (location: UserLocation) => void;
  onClose?: () => void;
  canDismiss?: boolean;
}

const CHOICE_OPTIONS: Array<{
  id: LocationChoice;
  title: string;
  description: string;
  badge?: string;
  icon: typeof Navigation;
}> = [
  {
    id: 'while_using',
    title: 'While Using the App',
    description:
      'Allow location access while you are actively using JeevanSetu to locate nearby emergency hospitals.',
    badge: 'Recommended',
    icon: Navigation,
  },
  {
    id: 'all_the_time',
    title: 'All the Time',
    description:
      'Continuous background tracking for ongoing emergency dispatch. Supported only on native mobile platforms, not standard web browsers.',
    icon: Clock,
  },
  {
    id: 'never',
    title: 'Never',
    description:
      'Continue without device location access and enter your city, area or PIN code manually.',
    icon: Slash,
  },
];

export function LocationPermissionModal({
  isOpen,
  onComplete,
  onClose,
  canDismiss = false,
}: LocationPermissionModalProps) {
  const prefersReducedMotion = useReducedMotion();
  const headingId = useId();
  const searchInputId = useId();
  const manualInputId = useId();

  const [selectedChoice, setSelectedChoice] = useState<LocationChoice>('while_using');
  const [accuracy, setAccuracy] = useState<LocationAccuracy>('precise');
  const [step, setStep] = useState<'choose' | 'manual' | 'background_notice' | 'success'>('choose');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [manualQuery, setManualQuery] = useState('');
  const [resolvedLocation, setResolvedLocation] = useState<UserLocation | null>(null);

  // Search another city/area state (Nominatim)
  const [citySearchQuery, setCitySearchQuery] = useState('');
  const [placeResults, setPlaceResults] = useState<PlaceSuggestion[]>([]);
  const [isSearchingPlaces, setIsSearchingPlaces] = useState(false);
  const [placeSearchError, setPlaceSearchError] = useState<string | null>(null);
  const [selectedPlace, setSelectedPlace] = useState<PlaceSuggestion | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMessage(null);
    setPlaceSearchError(null);
    setIsLoading(false);
    setStep('choose');
    setCitySearchQuery('');
    setPlaceResults([]);
    setSelectedPlace(null);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !canDismiss || !onClose) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, canDismiss, onClose]);

  // Debounced (~400ms) OpenStreetMap Nominatim lookup
  useEffect(() => {
    const activeQuery = (step === 'manual' ? manualQuery : citySearchQuery).trim();
    if (!isOpen || activeQuery.length < 2) {
      setPlaceResults([]);
      setIsSearchingPlaces(false);
      setPlaceSearchError(null);
      return;
    }

    // Skip network lookup when input exactly matches a selected place
    if (selectedPlace && selectedPlace.label === activeQuery) {
      return;
    }

    const controller = new AbortController();
    setIsSearchingPlaces(true);
    setPlaceSearchError(null);

    const timer = window.setTimeout(async () => {
      try {
        const results = await searchIndianPlaces(activeQuery, controller.signal);
        setPlaceResults(results);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setPlaceResults([]);
          setPlaceSearchError('Could not fetch suggestions right now.');
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearchingPlaces(false);
        }
      }
    }, 400);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [isOpen, step, citySearchQuery, manualQuery, selectedPlace]);

  const applySelectedPlace = (place: PlaceSuggestion) => {
    const nextLoc = buildSelectedPlaceLocation(place);
    setSelectedPlace(place);
    setResolvedLocation(nextLoc);
    onComplete(nextLoc);
    if (onClose && canDismiss) {
      onClose();
    }
  };

  const triggerForegroundGeolocation = async (choice: LocationChoice) => {
    if (isLoading) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const loc = await requestBrowserLocation(choice, accuracy);
      setResolvedLocation(loc);
      setStep('success');
      window.setTimeout(() => {
        onComplete(loc);
      }, 1150);
    } catch (err) {
      if (err instanceof LocationError) {
        setErrorMessage(err.message);
        if (err.reason === 'permission_denied' || err.reason === 'unsupported') {
          setStep('manual');
        }
      } else {
        setErrorMessage('Could not determine your location. Please enter your area manually.');
        setStep('manual');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleContinue = async () => {
    setErrorMessage(null);

    if (selectedPlace) {
      applySelectedPlace(selectedPlace);
      return;
    }

    if (citySearchQuery.trim().length >= 2) {
      setIsLoading(true);
      try {
        const matches =
          placeResults.length > 0 ? placeResults : await searchIndianPlaces(citySearchQuery);
        if (matches.length > 0) {
          applySelectedPlace(matches[0]);
          return;
        }
        onComplete(buildManualLocation(citySearchQuery));
        return;
      } catch {
        onComplete(buildManualLocation(citySearchQuery));
        return;
      } finally {
        setIsLoading(false);
      }
    }

    if (selectedChoice === 'while_using') {
      void triggerForegroundGeolocation('while_using');
      return;
    }

    if (selectedChoice === 'all_the_time') {
      if (!supportsBackgroundGeolocation()) {
        setStep('background_notice');
        return;
      }
      void triggerForegroundGeolocation('all_the_time');
      return;
    }

    setStep('manual');
  };

  const handleManualSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (selectedPlace) {
      applySelectedPlace(selectedPlace);
      return;
    }
    if (!manualQuery.trim()) {
      setErrorMessage('Please enter a city, neighbourhood, or PIN code to continue.');
      return;
    }

    setIsLoading(true);
    try {
      const matches =
        placeResults.length > 0 ? placeResults : await searchIndianPlaces(manualQuery);
      if (matches.length > 0) {
        applySelectedPlace(matches[0]);
        return;
      }
    } catch {
      // Fallback gracefully to plain manual query
    } finally {
      setIsLoading(false);
    }

    onComplete(buildManualLocation(manualQuery));
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto px-4 pt-6 pb-8 sm:pt-10"
          role="dialog"
          aria-modal="true"
          aria-labelledby={headingId}
        >
          {/* Backdrop */}
          <motion.div
            aria-hidden="true"
            className="fixed inset-0 bg-[var(--bg-overlay)] backdrop-blur-xs"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.22 }}
            onClick={() => {
              if (canDismiss && onClose) onClose();
            }}
          />

          {/* Modal Card */}
          <motion.div
            className="relative z-10 w-full max-w-[460px] rounded-[28px] border border-[var(--border-modal)] bg-[var(--bg-modal)] p-5 shadow-[var(--shadow-modal)] sm:p-6"
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: -12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -8 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            {canDismiss && onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close location settings"
                className="absolute top-4 right-4 inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-body)] transition hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}

            {/* Top Location Pin Icon */}
            <div className="flex flex-col items-center text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#134074]/15 to-[#1F8A7E]/20 text-[var(--text-secondary)] ring-1 ring-[#134074]/15 dark:from-[#1F8A7E]/25 dark:to-[#134074]/30 dark:ring-[#2DD4BF]/25">
                <MapPin className="h-6 w-6 text-[var(--text-secondary)]" aria-hidden="true" />
              </div>
              <h2
                id={headingId}
                className="font-display mt-3 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-[22px]"
              >
                Enable Location Access
              </h2>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--text-body)]">
                JeevanSetu uses your location to discover nearby hospitals, check emergency bed
                availability and help ambulances find the most suitable medical facility.
              </p>
            </div>

            {step === 'success' && resolvedLocation && (
              <motion.div
                initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                className="mt-5 rounded-2xl border border-[#1F8A7E]/30 bg-[var(--bg-surface)] p-5 text-center shadow-xs"
              >
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#1F8A7E]/15 text-[var(--accent-teal)]">
                  <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
                </div>
                <p className="font-display mt-3 text-base font-bold text-[var(--text-primary)]">
                  Location enabled successfully!
                </p>
                <p className="mt-1 text-sm font-medium text-[var(--accent-teal)]">{resolvedLocation.label}</p>
                <p className="mt-2 text-xs text-[var(--text-muted)]">
                  Preparing nearby emergency hospitals and bed availability...
                </p>
              </motion.div>
            )}

            {step === 'choose' && (
              <div className="mt-4 space-y-3.5">
                {/* Search Another City / Area Box */}
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 shadow-2xs">
                  <label
                    htmlFor={searchInputId}
                    className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]"
                  >
                    Search another location
                  </label>
                  <div className="relative mt-1.5">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-placeholder)]"
                      aria-hidden="true"
                    />
                    <input
                      id={searchInputId}
                      type="text"
                      value={citySearchQuery}
                      onChange={(e) => {
                        setCitySearchQuery(e.target.value);
                        setSelectedPlace(null);
                        setErrorMessage(null);
                      }}
                      placeholder="Search another city, area, or PIN code (e.g., Varanasi, Delhi, Salt Lake)..."
                      className="w-full rounded-xl border border-[var(--border-input)] bg-[var(--bg-input-soft)] py-2 pr-8 pl-9 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[#1F8A7E] focus:bg-[var(--bg-input)] focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25 sm:text-[13px]"
                    />
                    {isSearchingPlaces ? (
                      <Loader2
                        className="absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-[var(--accent-teal)]"
                        aria-hidden="true"
                      />
                    ) : (
                      citySearchQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setCitySearchQuery('');
                            setPlaceResults([]);
                            setSelectedPlace(null);
                          }}
                          aria-label="Clear location search"
                          className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full p-0.5 text-[var(--text-subtle)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )
                    )}
                  </div>

                  {/* Nominatim Search Results Dropdown */}
                  {(placeResults.length > 0 || placeSearchError) && (
                    <div className="mt-2 max-h-44 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-soft)] divide-y divide-[var(--border-soft)]">
                      {placeSearchError ? (
                        <p className="px-3 py-2 text-xs text-[var(--text-subtle)]">{placeSearchError}</p>
                      ) : (
                        placeResults.map((place) => (
                          <button
                            key={place.id}
                            type="button"
                            onClick={() => applySelectedPlace(place)}
                            className="flex w-full items-start gap-2.5 px-3 py-2 text-left transition hover:bg-[var(--bg-surface-active)] focus-visible:bg-[var(--bg-surface-active)] focus-visible:outline-none cursor-pointer"
                          >
                            <MapPin
                              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-teal)]"
                              aria-hidden="true"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                                {place.label}
                              </p>
                              <p className="truncate text-[11px] text-[var(--text-subtle)]">
                                {place.sublabel}
                              </p>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  )}

                  {/* Quick-Pick City Chips */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-medium text-[var(--text-subtle)]">Quick switch:</span>
                    {QUICK_CITY_PRESETS.map((city) => (
                      <button
                        key={city.id}
                        type="button"
                        onClick={() => applySelectedPlace(city)}
                        className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)] transition hover:border-[var(--accent-teal)] hover:bg-[var(--bg-surface-active)] hover:text-[var(--accent-teal-strong)] cursor-pointer"
                      >
                        {city.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Visual Precise vs Approximate preview cards */}
                {selectedChoice === 'while_using' && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setAccuracy('precise')}
                      className={`group flex flex-col rounded-2xl border p-2.5 text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] ${
                        accuracy === 'precise'
                          ? 'border-[#134074] bg-[#E8F1FA] shadow-xs dark:border-[#2DD4BF] dark:bg-[#12324A]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[#134074]/40'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                        <span
                          className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                            accuracy === 'precise'
                              ? 'border-[#134074] bg-[#134074] text-white dark:border-white dark:bg-white dark:text-[#0B2545]'
                              : 'border-[#9FB3C8] bg-[var(--bg-surface)] dark:border-white/55 dark:bg-transparent'
                          }`}
                        >
                          {accuracy === 'precise' && <Check className="h-2.5 w-2.5" />}
                        </span>
                        Precise
                      </div>
                      <div className="relative mt-2 h-14 w-full overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-soft)]">
                        <svg viewBox="0 0 120 56" className="h-full w-full" aria-hidden="true">
                          <path
                            d="M0 14 L120 26 M0 38 L120 12 M28 0 L42 56 M76 0 L64 56 M102 0 L96 56"
                            stroke="currentColor"
                            className="text-[#D7E3EE] dark:text-[#2A4365]"
                            strokeWidth="2"
                            fill="none"
                          />
                          <circle cx="60" cy="28" r="10" fill="#1F8A7E" fillOpacity="0.2" />
                          <circle cx="60" cy="27" r="5" fill="#1F8A7E" />
                        </svg>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setAccuracy('approximate')}
                      className={`group flex flex-col rounded-2xl border p-2.5 text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] ${
                        accuracy === 'approximate'
                          ? 'border-[#134074] bg-[#E8F1FA] shadow-xs dark:border-[#2DD4BF] dark:bg-[#12324A]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[#134074]/40'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                        <span
                          className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                            accuracy === 'approximate'
                              ? 'border-[#134074] bg-[#134074] text-white dark:border-white dark:bg-white dark:text-[#0B2545]'
                              : 'border-[#9FB3C8] bg-[var(--bg-surface)] dark:border-white/55 dark:bg-transparent'
                          }`}
                        >
                          {accuracy === 'approximate' && <Check className="h-2.5 w-2.5" />}
                        </span>
                        Approximate
                      </div>
                      <div className="relative mt-2 h-14 w-full overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-soft)]">
                        <svg viewBox="0 0 120 56" className="h-full w-full" aria-hidden="true">
                          <path
                            d="M0 22 L120 18 M0 42 L120 34 M36 0 L32 56 M82 0 L90 56"
                            stroke="#F5D061"
                            strokeWidth="2.5"
                            strokeOpacity="0.65"
                            fill="none"
                          />
                          <circle
                            cx="60"
                            cy="28"
                            r="17"
                            fill="#1F8A7E"
                            fillOpacity="0.22"
                            stroke="#1F8A7E"
                            strokeWidth="1.5"
                            strokeOpacity="0.5"
                          />
                        </svg>
                      </div>
                    </button>
                  </div>
                )}

                {/* Three Radio-Style Selectable Location Choices */}
                <div className="space-y-2" role="radiogroup" aria-label="Location access options">
                  {CHOICE_OPTIONS.map((option) => {
                    const isSelected = selectedChoice === option.id;
                    const Icon = option.icon;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => {
                          setSelectedChoice(option.id);
                          setErrorMessage(null);
                        }}
                        className={`flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] ${
                          isSelected
                            ? 'border-[#1F8A7E] bg-[var(--bg-surface)] shadow-[0_6px_20px_-6px_rgba(31,138,126,0.22)] ring-1 ring-[#1F8A7E]/30'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 hover:border-[#1F8A7E]/40 hover:bg-[var(--bg-surface)]'
                        }`}
                      >
                        <div
                          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors ${
                            isSelected
                              ? 'bg-[#1F8A7E]/15 text-[var(--accent-teal)]'
                              : 'bg-[var(--bg-surface-muted)] text-[var(--text-muted)]'
                          }`}
                        >
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-[var(--text-primary)]">
                              {option.title}
                            </span>
                            {option.badge && (
                              <span className="rounded-full bg-[#1F8A7E]/15 px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-teal-strong)]">
                                {option.badge}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-muted)]">
                            {option.description}
                          </p>
                        </div>

                        <span
                          aria-hidden="true"
                          className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                            isSelected
                              ? 'border-[#1F8A7E] bg-[#1F8A7E] text-white dark:border-white dark:bg-white dark:text-[#0B2545]'
                              : 'border-[var(--border-input)] bg-[var(--bg-surface)] dark:border-white/55 dark:bg-transparent'
                          }`}
                        >
                          {isSelected && <Check className="h-3 w-3 stroke-[3]" />}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {errorMessage && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span>{errorMessage}</span>
                  </div>
                )}

                <div className="flex items-center justify-center gap-1.5 pt-0.5 text-xs text-[var(--text-muted)]">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--accent-teal)]" aria-hidden="true" />
                  <span>Your location is used to provide relevant emergency services.</span>
                </div>

                <button
                  type="button"
                  onClick={() => void handleContinue()}
                  disabled={isLoading}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0B2545] via-[#134074] to-[#1F8A7E] px-6 py-3 text-sm font-semibold text-white shadow-[0_10px_24px_-8px_rgba(19,64,116,0.5)] transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-70 cursor-pointer"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Getting your location...</span>
                    </>
                  ) : (
                    <span>Continue</span>
                  )}
                </button>
              </div>
            )}

            {step === 'background_notice' && (
              <div className="mt-5 space-y-4">
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-left shadow-xs">
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#134074]/10 text-[var(--text-secondary)] dark:bg-blue-950/60">
                      <Info className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-[var(--text-primary)]">
                        Background location is not supported in web browsers
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                        Standard browsers only allow location access while JeevanSetu is open in an
                        active tab. Continuous &ldquo;All the Time&rdquo; ambulance tracking will
                        be available in our native Android and iOS apps.
                      </p>
                    </div>
                  </div>
                </div>

                {errorMessage && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span>{errorMessage}</span>
                  </div>
                )}

                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => void triggerForegroundGeolocation('while_using')}
                    className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0B2545] to-[#1F8A7E] px-5 py-3 text-sm font-semibold text-white shadow-md transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer disabled:opacity-70"
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Requesting active-session location...</span>
                      </>
                    ) : (
                      <span>Use While Using the App Instead</span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setErrorMessage(null);
                      setStep('manual');
                    }}
                    className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-2.5 text-sm font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer"
                  >
                    Enter Location Manually
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setErrorMessage(null);
                      setStep('choose');
                    }}
                    className="w-full py-1 text-center text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Back to options
                  </button>
                </div>
              </div>
            )}

            {step === 'manual' && (
              <form onSubmit={(e) => void handleManualSubmit(e)} className="mt-5 space-y-3.5">
                {errorMessage && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span>{errorMessage}</span>
                  </div>
                )}

                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                  <label
                    htmlFor={manualInputId}
                    className="block text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]"
                  >
                    Search city, area or PIN code
                  </label>
                  <div className="relative mt-2">
                    <input
                      id={manualInputId}
                      type="text"
                      value={manualQuery}
                      onChange={(e) => {
                        setManualQuery(e.target.value);
                        setSelectedPlace(null);
                        if (errorMessage) setErrorMessage(null);
                      }}
                      placeholder="e.g. Varanasi, New Delhi, Salt Lake or 700020"
                      autoFocus
                      className="w-full rounded-xl border border-[var(--border-input)] bg-[var(--bg-input-soft)] px-3.5 py-2.5 pr-8 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[#1F8A7E] focus:bg-[var(--bg-input)] focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
                    />
                    {isSearchingPlaces && (
                      <Loader2
                        className="absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 animate-spin text-[var(--accent-teal)]"
                        aria-hidden="true"
                      />
                    )}
                  </div>

                  {placeResults.length > 0 && (
                    <div className="mt-2 max-h-40 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-soft)] divide-y divide-[var(--border-soft)]">
                      {placeResults.map((place) => (
                        <button
                          key={place.id}
                          type="button"
                          onClick={() => applySelectedPlace(place)}
                          className="flex w-full items-start gap-2.5 px-3 py-2 text-left transition hover:bg-[var(--bg-surface-active)] cursor-pointer"
                        >
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-teal)]" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                              {place.label}
                            </p>
                            <p className="truncate text-[11px] text-[var(--text-subtle)]">{place.sublabel}</p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="mt-3">
                    <p className="text-[11px] font-medium text-[var(--text-subtle)]">Quick cities:</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {QUICK_CITY_PRESETS.map((city) => (
                        <button
                          key={city.id}
                          type="button"
                          onClick={() => applySelectedPlace(city)}
                          className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition hover:border-[var(--accent-teal)] hover:bg-[#1F8A7E]/15 cursor-pointer"
                        >
                          {city.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0B2545] to-[#1F8A7E] px-6 py-3 text-sm font-semibold text-white shadow-md transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer disabled:opacity-70"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Finding hospitals...</span>
                    </>
                  ) : (
                    <span>Continue with Selected Location</span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setErrorMessage(null);
                    setStep('choose');
                  }}
                  className="w-full py-1 text-center text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Back to location choices
                </button>
              </form>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
