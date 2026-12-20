import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Ambulance,
  ArrowRight,
  Bed,
  Brain,
  FirstAid,
  Heartbeat,
  MagnifyingGlass,
  Microphone,
  MicrophoneSlash,
  PhoneCall,
  Stethoscope,
  Wind,
  type Icon,
} from '@phosphor-icons/react';
import type { AuthUser, Hospital, Lodge, SpecialtyKey, UserLocation } from '../types';
import { fetchHospitals } from '../services/hospitalService';
import {
  matchSymptomsToSpecialty,
  SPECIALTY_META,
  type SymptomMatchResult,
} from '../services/symptomTriage';
import { UserProfileHeader } from '../components/UserProfileHeader';
import { LocationPermissionModal } from '../components/LocationPermissionModal';
import { WinterSheltersPreview } from '../components/WinterSheltersPreview';

interface TriageHubScreenProps {
  user: AuthUser;
  location: UserLocation;
  onUpdateLocation: (location: UserLocation) => void;
  onSignOut: () => void;
  onNavigateToDashboard: (options: {
    specialty?: SpecialtyKey | 'all';
    searchQuery?: string;
  }) => void;
  onOpenFamilyAssistance?: () => void;
  refreshTrigger?: number;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

const SPECIALTY_KEYS: SpecialtyKey[] = ['cardiac', 'neuro', 'trauma', 'respiratory'];

const SPECIALTY_ICONS: Record<SpecialtyKey, Icon> = {
  cardiac: Heartbeat,
  neuro: Brain,
  trauma: FirstAid,
  respiratory: Wind,
};

const EXAMPLE_SYMPTOMS = [
  'Chest pain & sweating',
  'Sudden slurred speech',
  'Road accident fracture',
  'Severe breathlessness',
];

export function TriageHubScreen({
  user,
  location,
  onUpdateLocation,
  onSignOut,
  onNavigateToDashboard,
  onOpenFamilyAssistance,
  refreshTrigger = 0,
}: TriageHubScreenProps) {
  const prefersReducedMotion = useReducedMotion();
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [lodges, setLodges] = useState<Lodge[]>([]);
  const [isLoadingHospitals, setIsLoadingHospitals] = useState(true);
  const [isLocationModalOpen, setIsLocationModalOpen] = useState(false);

  // Search + voice typing state
  const [searchQuery, setSearchQuery] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [voiceMessage, setVoiceMessage] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const isSpeechSupported = useMemo(() => getSpeechRecognitionConstructor() !== null, []);

  // Symptom matcher state
  const [symptomInput, setSymptomInput] = useState('');
  const [matchResult, setMatchResult] = useState<SymptomMatchResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadSummary() {
      setIsLoadingHospitals(true);
      try {
        const data = await fetchHospitals({
          lat: location.lat,
          lng: location.lng,
          city: location.city || location.label,
        });
        if (!cancelled) {
          setHospitals(data.hospitals);
          setLodges(data.lodges || []);
        }
      } catch {
        // Keep card counts gracefully at 0 if summary fetch fails
      } finally {
        if (!cancelled) {
          setIsLoadingHospitals(false);
        }
      }
    }
    void loadSummary();
    return () => {
      cancelled = true;
    };
  }, [location.lat, location.lng, location.label, location.updatedAt, refreshTrigger]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
    };
  }, []);

  const specialtyCounts = useMemo(() => {
    const counts: Record<SpecialtyKey, { beds: number; hospitalsReady: number }> = {
      cardiac: { beds: 0, hospitalsReady: 0 },
      neuro: { beds: 0, hospitalsReady: 0 },
      trauma: { beds: 0, hospitalsReady: 0 },
      respiratory: { beds: 0, hospitalsReady: 0 },
    };

    for (const hospital of hospitals) {
      for (const key of SPECIALTY_KEYS) {
        const beds = hospital.specialties?.[key]?.bedsAvailable ?? 0;
        counts[key].beds += beds;
        if (beds > 0) {
          counts[key].hospitalsReady += 1;
        }
      }
    }
    return counts;
  }, [hospitals]);

  const handleSearchSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      onNavigateToDashboard({ specialty: 'all' });
      return;
    }

    const lower = trimmed.toLowerCase();
    const matchedSpecialty = SPECIALTY_KEYS.find((key) => lower === key);
    if (matchedSpecialty) {
      onNavigateToDashboard({ specialty: matchedSpecialty, searchQuery: '' });
      return;
    }

    onNavigateToDashboard({ specialty: 'all', searchQuery: trimmed });
  };

  const handleVoiceToggle = () => {
    setVoiceMessage(null);

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    const RecognitionCtor = getSpeechRecognitionConstructor();
    if (!RecognitionCtor) {
      setVoiceMessage(
        'Voice typing is not supported in this browser. Please type your search query directly.'
      );
      return;
    }

    try {
      const recognition = new RecognitionCtor();
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.lang = 'en-IN';

      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim() || '';
        if (transcript) {
          setSearchQuery(transcript);
          setVoiceMessage(`Heard: "${transcript}" — press Search or Enter to view hospitals.`);
        }
      };

      recognition.onerror = (event) => {
        if (event.error === 'not-allowed') {
          setVoiceMessage('Microphone permission was denied. Please allow mic access or type.');
        } else if (event.error !== 'aborted') {
          setVoiceMessage('Could not capture voice input. Please try again or type.');
        }
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      setIsListening(true);
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceMessage('Unable to start voice typing in this browser.');
    }
  };

  const handleMatchSpecialist = (event?: FormEvent) => {
    if (event) event.preventDefault();
    if (!symptomInput.trim()) return;
    setMatchResult(matchSymptomsToSpecialty(symptomInput));
  };

  return (
    <div className="bg-jeevan-atmosphere min-h-dvh">
      <UserProfileHeader
        user={user}
        location={location}
        onEditLocation={() => setIsLocationModalOpen(true)}
        onSignOut={onSignOut}
        containerClassName="max-w-6xl"
        showEmailBadge={false}
        editorialGreeting
        showBrand={false}
        showAccountControls={false}
        showLocationOnMobile={false}
        compactMobile
        subtitle="Search nearby hospitals, call 108 in emergencies, or let our triage aid guide you to the right specialist."
      />

      <main className="mx-auto max-w-6xl space-y-3.5 px-3 py-3.5 sm:space-y-5 sm:px-6 sm:py-6 lg:space-y-6 lg:py-7">
        {/* 1. Prominent Hospital & Specialty Search Bar with Voice Typing */}
        <motion.section
          initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          aria-label="Hospital and specialty search"
          className="ocean-card rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 shadow-[var(--shadow-card)] sm:rounded-[28px] sm:p-4 lg:p-5"
        >
          <form
            onSubmit={handleSearchSubmit}
            className="flex items-center gap-2 sm:gap-3"
          >
            <div className="relative min-w-0 flex-1">
              <MagnifyingGlass
                weight="fill"
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-placeholder)] sm:left-4"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search hospitals or specialties..."
                aria-label="Search hospitals or specialties"
                className="ocean-input w-full rounded-xl border border-[var(--border-input)] bg-[var(--bg-input-soft)] py-2.5 pr-11 pl-9 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] transition focus:border-[#1F8A7E] focus:bg-[var(--bg-input)] focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25 sm:rounded-2xl sm:py-3 sm:pr-14 sm:pl-11 sm:text-sm"
              />

              <button
                type="button"
                onClick={handleVoiceToggle}
                title={
                  isSpeechSupported
                    ? isListening
                      ? 'Stop voice typing'
                      : 'Voice search'
                    : 'Voice typing is not supported in this browser'
                }
                aria-label={
                  isSpeechSupported
                    ? isListening
                      ? 'Stop voice typing'
                      : 'Start voice typing'
                    : 'Voice typing unavailable in this browser'
                }
                aria-pressed={isListening}
                className={`absolute top-1/2 right-1.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] sm:right-2.5 sm:h-9 sm:w-9 sm:rounded-xl cursor-pointer ${
                  isListening
                    ? 'border-red-200 bg-red-50 text-red-600 dark:border-red-800/70 dark:bg-red-950/60 dark:text-red-300'
                    : isSpeechSupported
                    ? 'ocean-well ocean-well-interactive border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[#1F8A7E]/50 hover:bg-[var(--bg-surface-tint)] hover:text-[var(--accent-teal)]'
                    : 'ocean-well border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-placeholder)]'
                }`}
              >
                {isListening && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 animate-ping rounded-lg bg-red-400/25 sm:rounded-xl"
                  />
                )}
                {isSpeechSupported ? (
                  <Microphone weight="fill" className="relative h-4 w-4" aria-hidden="true" />
                ) : (
                  <MicrophoneSlash weight="fill" className="relative h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>

            <button
              type="submit"
              aria-label="Search hospitals"
              className="inline-flex h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#0B2545] via-[#134074] to-[#1F8A7E] px-3.5 text-xs font-semibold text-white shadow-[0_10px_24px_-8px_rgba(19,64,116,0.45)] transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] focus-visible:ring-offset-2 sm:min-h-[46px] sm:gap-2 sm:px-6 sm:text-sm cursor-pointer"
            >
              <MagnifyingGlass weight="fill" className="h-4 w-4" aria-hidden="true" />
              <span className="hidden min-[380px]:inline">Search</span>
            </button>
          </form>

          {(isListening || voiceMessage) && (
            <div
              role="status"
              className="mt-2 flex items-center gap-2 px-1 text-xs font-medium text-[var(--text-body)]"
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  isListening ? 'animate-pulse bg-red-500' : 'bg-[#1F8A7E]'
                }`}
                aria-hidden="true"
              />
              <span className="min-w-0 break-words">
                {isListening
                  ? 'Listening... speak hospital name or specialty clearly'
                  : voiceMessage}
              </span>
            </div>
          )}
        </motion.section>

        {/* 2. Quick Action Row (2 Cards) */}
        <motion.section
          initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.05 }}
          aria-label="Quick emergency actions"
          className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-4"
        >
          {/* Left Card: Call Ambulance (108) — soft light-red / deep crimson emergency tint */}
          <a
            href="tel:108"
            className="group flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-[#FEF2F2] p-3.5 shadow-[0_8px_28px_-12px_rgba(153,27,27,0.14)] transition hover:border-red-300 hover:bg-red-100/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 sm:gap-4 sm:rounded-3xl sm:p-5 dark:border-red-800/70 dark:bg-red-950/45 dark:hover:border-red-700 dark:hover:bg-red-950/65"
          >
            <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white shadow-xs sm:h-12 sm:w-12 sm:rounded-2xl">
                <Ambulance weight="fill" className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="font-garamond-semibold text-[1.25rem] leading-tight text-red-800 dark:text-red-200 sm:text-[1.5rem]">
                  Emergency Ambulance
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-red-700/85 dark:text-red-300/85 sm:text-xs">
                  Immediate toll-free national emergency dispatch
                </p>
              </div>
            </div>

            <span className="inline-flex min-h-[40px] w-full shrink-0 items-center justify-center gap-1.5 rounded-full bg-red-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition group-hover:bg-red-700 min-[480px]:w-auto">
              <PhoneCall weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Call Ambulance (108)</span>
            </span>
          </a>

          {/* Right Card: Find Hospital -> */}
          <button
            type="button"
            onClick={() => onNavigateToDashboard({ specialty: 'all' })}
            className="group flex items-center justify-between gap-3 rounded-2xl bg-gradient-to-br from-[#0B2545] via-[#134074] to-[#176B63] p-3.5 text-left text-white shadow-[0_20px_50px_-18px_rgba(11,37,69,0.45)] transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] focus-visible:ring-offset-2 sm:gap-4 sm:rounded-3xl sm:p-5 cursor-pointer"
          >
            <div className="min-w-0">
              <p className="font-garamond-semibold text-[1.25rem] leading-tight sm:text-[1.5rem]">
                Find Hospital &rarr;
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-white/80 sm:text-xs">
                View all nearby hospitals with real-time bed counts
              </p>
              <span className="mt-2 inline-flex items-center rounded-full bg-white/12 px-2.5 py-0.5 text-[10px] font-medium text-[#B8F2E6] sm:mt-3 sm:text-[11px]">
                All Specialties
              </span>
            </div>

            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/14 text-[#7CE7D7] transition group-hover:translate-x-0.5 group-hover:bg-white/20 sm:h-11 sm:w-11 sm:rounded-2xl">
              <ArrowRight weight="bold" className="h-5 w-5" aria-hidden="true" />
            </span>
          </button>
        </motion.section>

        {/* 3. Select Required Specialty (4 Clickable Cards) */}
        <motion.section
          initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.1 }}
        >
          <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 sm:mb-3.5">
            <h2 className="font-display text-base font-bold text-[var(--text-primary)] sm:text-lg">
              Select Required Specialty
            </h2>
            <span className="text-[11px] font-medium text-[var(--text-muted)] sm:text-xs">
              Tap a department to view ready hospitals
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 min-[350px]:grid-cols-2 sm:gap-3.5 lg:grid-cols-4">
            {SPECIALTY_KEYS.map((key) => {
              const meta = SPECIALTY_META[key];
              const Icon = SPECIALTY_ICONS[key];
              const stats = specialtyCounts[key];

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onNavigateToDashboard({ specialty: key })}
                  className="ocean-card ocean-card-interactive group flex min-w-0 flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-left shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 hover:border-[#1F8A7E]/50 hover:bg-[var(--bg-surface-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] sm:rounded-3xl sm:p-4 lg:p-5 cursor-pointer"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="ocean-well flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#134074]/12 to-[#1F8A7E]/18 text-[var(--text-secondary)] transition group-hover:text-[var(--accent-teal)] sm:h-11 sm:w-11 sm:rounded-2xl dark:text-[#47C2AE]">
                        <Icon weight="fill" className="h-[18px] w-[18px] sm:h-[22px] sm:w-[22px]" aria-hidden="true" />
                      </div>
                      <ArrowRight
                        weight="bold"
                        className="h-3.5 w-3.5 shrink-0 text-[var(--text-placeholder)] transition group-hover:translate-x-0.5 group-hover:text-[var(--accent-teal)] sm:h-4 sm:w-4"
                        aria-hidden="true"
                      />
                    </div>

                    <h3 className="font-display mt-2.5 text-sm leading-tight font-bold text-[var(--text-primary)] sm:mt-3.5 sm:text-base">
                      {meta.label}
                    </h3>
                    <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-muted)] sm:text-xs">
                      {meta.shortDescription}
                    </p>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-[var(--border-soft)] pt-2 text-[11px] sm:mt-4 sm:pt-3 sm:text-xs">
                    {isLoadingHospitals ? (
                      <span className="h-4 w-24 animate-pulse rounded bg-[var(--bg-surface-muted)]" />
                    ) : (
                      <>
                        <span className="inline-flex items-center gap-1 font-semibold text-[var(--accent-teal-strong)] dark:rounded-full dark:border dark:border-[#004D74] dark:bg-[rgba(3,32,48,0.80)] dark:px-2 dark:py-0.5 dark:text-[#7CE0D3]">
                          <Bed weight="fill" className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4 dark:text-[#47C2AE]" aria-hidden="true" />
                          <span>
                            {stats.beds} bed{stats.beds === 1 ? '' : 's'}
                            <span className="hidden sm:inline"> live</span>
                          </span>
                        </span>
                        <span className="text-[var(--text-subtle)]">
                          {stats.hospitalsReady} hosp.
                          <span className="sr-only">
                            {stats.hospitalsReady === 1 ? 'hospital' : 'hospitals'}
                          </span>
                        </span>
                      </>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </motion.section>

        {/* 4. AI-Assisted Hospital Search Box */}
        <motion.section
          initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.14 }}
          className="ocean-card rounded-2xl border border-[var(--border-modal)] bg-[var(--bg-modal)] p-3.5 shadow-[var(--shadow-card)] sm:rounded-[28px] sm:p-5 lg:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-2 sm:gap-3">
            <div className="flex min-w-0 items-start gap-2.5 sm:gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0B2545] to-[#1F8A7E] text-white shadow-xs sm:h-10 sm:w-10 sm:rounded-2xl">
                <Stethoscope weight="fill" className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-[15px] leading-snug font-bold text-[var(--text-primary)] sm:text-lg">
                  AI-Assisted Hospital Search — Let&rsquo;s help you find the right specialist
                </h2>
                <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-muted)] sm:text-sm">
                  Not sure which department to pick? Describe what the patient is experiencing.
                </p>
              </div>
            </div>

            <span className="ocean-well rounded-full border border-[#1F8A7E]/30 bg-[var(--bg-surface)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--accent-teal-strong)] sm:px-3 sm:py-1 sm:text-[11px]">
              Demo triage aid — not a medical diagnosis
            </span>
          </div>

          <form onSubmit={handleMatchSpecialist} className="mt-3 space-y-2.5 sm:mt-4 sm:space-y-3">
            <div className="ocean-well rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 sm:p-4">
              <textarea
                rows={2}
                value={symptomInput}
                onChange={(e) => {
                  setSymptomInput(e.target.value);
                  if (matchResult) setMatchResult(null);
                }}
                placeholder="Describe the patient's symptoms or observations..."
                aria-label="Describe the patient's symptoms or observations"
                className="ocean-input w-full resize-none rounded-xl border border-[var(--border-input)] bg-[var(--bg-input-soft)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[#1F8A7E] focus:bg-[var(--bg-input)] focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25 sm:px-3.5 sm:py-2.5 sm:text-sm"
              />

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2.5 sm:mt-3 sm:gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {EXAMPLE_SYMPTOMS.map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => {
                        setSymptomInput(example);
                        setMatchResult(null);
                      }}
                      className="ocean-well ocean-well-interactive rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] transition hover:border-[var(--accent-teal)] hover:bg-[var(--bg-surface-active)] hover:text-[var(--accent-teal-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] sm:px-3 sm:text-xs cursor-pointer"
                    >
                      {example}
                    </button>
                  ))}
                </div>

                <button
                  type="submit"
                  disabled={!symptomInput.trim()}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0B2545] via-[#134074] to-[#1F8A7E] px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] disabled:pointer-events-none disabled:opacity-55 sm:w-auto sm:text-sm cursor-pointer"
                >
                  <Stethoscope weight="fill" className="h-4 w-4" aria-hidden="true" />
                  <span>Match Specialist</span>
                </button>
              </div>
            </div>
          </form>

          {matchResult && (
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="ocean-well mt-3 rounded-2xl border border-[#1F8A7E]/30 bg-[var(--bg-surface)] p-3.5 shadow-xs sm:mt-4 sm:p-5"
            >
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center sm:gap-4">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#1F8A7E]/15 px-2.5 py-0.5 text-xs font-semibold text-[var(--accent-teal-strong)]">
                      Recommended Department: {matchResult.departmentLabel}
                    </span>
                    <span className="text-xs font-medium text-[var(--text-subtle)]">
                      {specialtyCounts[matchResult.specialty].beds} live bed
                      {specialtyCounts[matchResult.specialty].beds === 1 ? '' : 's'} available nearby
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--text-body)] sm:text-sm">{matchResult.explanation}</p>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigateToDashboard({ specialty: matchResult.specialty })}
                  className="inline-flex min-h-[42px] w-full shrink-0 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0B2545] to-[#1F8A7E] px-5 py-2.5 text-center text-xs font-semibold text-white shadow-md transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] sm:min-h-[44px] sm:w-auto sm:text-sm cursor-pointer"
                >
                  <span>View Matching {matchResult.departmentLabel} Hospitals &rarr;</span>
                </button>
              </div>
            </motion.div>
          )}
        </motion.section>

        {/* 5. Family Winter Shelters Preview Card */}
        {onOpenFamilyAssistance && (
          <WinterSheltersPreview
            hospitals={hospitals}
            lodges={lodges}
            location={location}
            isLoading={isLoadingHospitals}
            onOpenFamilyAssistance={onOpenFamilyAssistance}
          />
        )}
      </main>

      <LocationPermissionModal
        isOpen={isLocationModalOpen}
        onComplete={(updated) => {
          onUpdateLocation(updated);
          setIsLocationModalOpen(false);
        }}
        onClose={() => setIsLocationModalOpen(false)}
        canDismiss={true}
      />
    </div>
  );
}
