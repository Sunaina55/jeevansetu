import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import type {
  ActiveBedHold,
  AuthUser,
  Hospital,
  SidebarNavKey,
  SpecialtyKey,
  StaffSession,
  UserLocation,
} from './types';
import {
  fetchAuthConfig,
  fetchCurrentUser,
  getGoogleAuthUrl,
  logoutSession,
  mapAuthErrorCode,
} from './services/authService';
import { fetchStaffSession, logoutHospitalStaff } from './services/staffAuthService';
import { loadSavedLocation, saveUserLocation } from './services/locationService';
import { releaseHospitalBed } from './services/hospitalService';
import { ActiveBedHoldBanner } from './components/ActiveBedHoldBanner';
import { SidebarLayout } from './components/SidebarLayout';
import { LocationPermissionModal } from './components/LocationPermissionModal';
import { LandingScreen } from './screens/LandingScreen';
import { WelcomeScreen } from './screens/WelcomeScreen';
import { TriageHubScreen } from './screens/TriageHubScreen';
import { DashboardScreen } from './screens/DashboardScreen';
import { HospitalDetailScreen } from './screens/HospitalDetailScreen';
import { FamilyAssistanceScreen } from './screens/FamilyAssistanceScreen';
import { AmbulanceAssistanceScreen } from './screens/AmbulanceAssistanceScreen';
import { HospitalStaffLoginScreen } from './screens/HospitalStaffLoginScreen';
import { HospitalRegistrationScreen } from './screens/HospitalRegistrationScreen';
import { AdminPortalScreen } from './screens/AdminPortalScreen';
import { HospitalStaffPortalScreen } from './screens/HospitalStaffPortalScreen';

type InAppView =
  | 'triage'
  | 'dashboard'
  | 'hospital-detail'
  | 'family-assistance'
  | 'ambulance'
  | 'staff-login'
  | 'staff-register'
  | 'admin-portal'
  | 'staff-portal';

interface AppHistoryState {
  jeevanSetuScreen: InAppView;
  selectedSpecialty: SpecialtyKey | 'all';
  searchQuery: string;
  selectedHospitalId: string | null;
  selectedHospital?: Hospital | null;
  detailPreselectedSpecialty?: SpecialtyKey | 'all';
}

const VALID_SPECIALTIES: SpecialtyKey[] = ['cardiac', 'neuro', 'trauma', 'respiratory'];
const ACTIVE_HOLD_KEY_PREFIX = 'jeevansetu_active_hold_';

function loadStoredActiveHold(userId: string): ActiveBedHold | null {
  try {
    const raw = localStorage.getItem(`${ACTIVE_HOLD_KEY_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveBedHold;
    if (!parsed?.bedId || !parsed?.hospitalId || !parsed?.expiresAt) return null;
    if (Date.parse(parsed.expiresAt) <= Date.now()) {
      localStorage.removeItem(`${ACTIVE_HOLD_KEY_PREFIX}${userId}`);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function saveStoredActiveHold(userId: string, hold: ActiveBedHold | null): void {
  try {
    if (!hold) {
      localStorage.removeItem(`${ACTIVE_HOLD_KEY_PREFIX}${userId}`);
    } else {
      localStorage.setItem(`${ACTIVE_HOLD_KEY_PREFIX}${userId}`, JSON.stringify(hold));
    }
  } catch {
    // Ignore storage errors safely
  }
}

function buildHashForScreen(state: AppHistoryState): string {
  switch (state.jeevanSetuScreen) {
    case 'dashboard':
      return '#/dashboard';
    case 'hospital-detail':
      return state.selectedHospitalId
        ? `#/hospital/${encodeURIComponent(state.selectedHospitalId)}`
        : '#/dashboard';
    case 'family-assistance':
      return '#/family-assistance';
    case 'ambulance':
      return '#/ambulance';
    case 'staff-login':
      return '#/staff-login';
    case 'staff-register':
      return '#/staff-register';
    case 'admin-portal':
      return '#/admin';
    case 'staff-portal':
      return '#/staff-portal';
    default:
      return '#/triage';
  }
}

function parseInitialScreenFromLocation(): AppHistoryState {
  const existingState = window.history.state as Partial<AppHistoryState> | null;
  if (existingState && existingState.jeevanSetuScreen) {
    const validSpecialty =
      existingState.selectedSpecialty === 'all' ||
      (existingState.selectedSpecialty &&
        VALID_SPECIALTIES.includes(existingState.selectedSpecialty))
        ? existingState.selectedSpecialty
        : 'all';

    return {
      jeevanSetuScreen: existingState.jeevanSetuScreen,
      selectedSpecialty: validSpecialty,
      searchQuery: typeof existingState.searchQuery === 'string' ? existingState.searchQuery : '',
      selectedHospitalId: existingState.selectedHospitalId || null,
      selectedHospital: existingState.selectedHospital || null,
      detailPreselectedSpecialty: existingState.detailPreselectedSpecialty || validSpecialty,
    };
  }

  const hash = window.location.hash;
  if (hash.startsWith('#/hospital/')) {
    const id = decodeURIComponent(hash.slice('#/hospital/'.length).split('?')[0] || '');
    if (id) {
      return {
        jeevanSetuScreen: 'hospital-detail',
        selectedSpecialty: 'all',
        searchQuery: '',
        selectedHospitalId: id,
        selectedHospital: null,
        detailPreselectedSpecialty: 'all',
      };
    }
  }

  if (hash.startsWith('#/family-assistance')) {
    return {
      jeevanSetuScreen: 'family-assistance',
      selectedSpecialty: 'all',
      searchQuery: '',
      selectedHospitalId: null,
      selectedHospital: null,
      detailPreselectedSpecialty: 'all',
    };
  }

  if (hash.startsWith('#/ambulance')) {
    return {
      jeevanSetuScreen: 'ambulance',
      selectedSpecialty: 'all',
      searchQuery: '',
      selectedHospitalId: null,
      selectedHospital: null,
      detailPreselectedSpecialty: 'all',
    };
  }

  if (hash.startsWith('#/staff-register')) {
    return {
      jeevanSetuScreen: 'staff-register',
      selectedSpecialty: 'all',
      searchQuery: '',
      selectedHospitalId: null,
      selectedHospital: null,
      detailPreselectedSpecialty: 'all',
    };
  }

  if (hash.startsWith('#/admin')) {
    return {
      jeevanSetuScreen: 'admin-portal',
      selectedSpecialty: 'all',
      searchQuery: '',
      selectedHospitalId: null,
      selectedHospital: null,
      detailPreselectedSpecialty: 'all',
    };
  }

  if (hash.startsWith('#/staff-login')) {
    return {
      jeevanSetuScreen: 'staff-login',
      selectedSpecialty: 'all',
      searchQuery: '',
      selectedHospitalId: null,
      selectedHospital: null,
      detailPreselectedSpecialty: 'all',
    };
  }

  if (hash.startsWith('#/staff-portal')) {
    return {
      jeevanSetuScreen: 'staff-portal',
      selectedSpecialty: 'all',
      searchQuery: '',
      selectedHospitalId: null,
      selectedHospital: null,
      detailPreselectedSpecialty: 'all',
    };
  }

  if (hash.startsWith('#/dashboard')) {
    return {
      jeevanSetuScreen: 'dashboard',
      selectedSpecialty: 'all',
      searchQuery: '',
      selectedHospitalId: null,
      selectedHospital: null,
      detailPreselectedSpecialty: 'all',
    };
  }

  return {
    jeevanSetuScreen: 'triage',
    selectedSpecialty: 'all',
    searchQuery: '',
    selectedHospitalId: null,
    selectedHospital: null,
    detailPreselectedSpecialty: 'all',
  };
}

function mapViewToSidebarKey(view: InAppView): SidebarNavKey {
  if (view === 'hospital-detail') return 'dashboard';
  if (view === 'staff-login' || view === 'staff-register' || view === 'admin-portal') {
    return 'staff-portal';
  }
  return view;
}

export function App() {
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [userLocation, setUserLocation] = useState<UserLocation | null>(null);
  const [googleConfigured, setGoogleConfigured] = useState<boolean | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [hasPlayedIntro, setHasPlayedIntro] = useState(false);

  // Hospital staff authentication state (separate HttpOnly session from patient OAuth)
  const [staffSession, setStaffSession] = useState<StaffSession | null>(null);
  const [staffAuthNotice, setStaffAuthNotice] = useState<string | null>(null);

  // Global location modal accessible from sidebar on any authenticated screen
  const [isSidebarLocationModalOpen, setIsSidebarLocationModalOpen] = useState(false);

  // Lifted active bed hold state synced with localStorage
  const [activeHold, setActiveHold] = useState<ActiveBedHold | null>(null);
  const [holdExpiredNotice, setHoldExpiredNotice] = useState<string | null>(null);
  const [holdRefreshKey, setHoldRefreshKey] = useState(0);

  // Navigation state
  const [activeView, setActiveView] = useState<InAppView>('triage');
  const [selectedSpecialty, setSelectedSpecialty] = useState<SpecialtyKey | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedHospitalId, setSelectedHospitalId] = useState<string | null>(null);
  const [selectedHospital, setSelectedHospital] = useState<Hospital | null>(null);
  const [detailPreselectedSpecialty, setDetailPreselectedSpecialty] = useState<
    SpecialtyKey | 'all'
  >('all');

  const historyDepthRef = useRef(0);

  const applyHistoryState = useCallback((state: AppHistoryState) => {
    setActiveView(state.jeevanSetuScreen);
    setSelectedSpecialty(state.selectedSpecialty);
    setSearchQuery(state.searchQuery);
    setSelectedHospitalId(state.selectedHospitalId);
    setSelectedHospital(state.selectedHospital ?? null);
    setDetailPreselectedSpecialty(state.detailPreselectedSpecialty ?? state.selectedSpecialty);
  }, []);

  const replaceAppHistory = useCallback(
    (state: AppHistoryState) => {
      window.history.replaceState(state, '', buildHashForScreen(state));
      applyHistoryState(state);
    },
    [applyHistoryState]
  );

  const pushAppHistory = useCallback(
    (state: AppHistoryState) => {
      historyDepthRef.current += 1;
      window.history.pushState(state, '', buildHashForScreen(state));
      applyHistoryState(state);
    },
    [applyHistoryState]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const errorCode = params.get('auth_error');
    const authParam = params.get('auth');

    if (errorCode) {
      setAuthError(mapAuthErrorCode(errorCode));
    }

    if (errorCode || authParam) {
      const cleanUrl = window.location.pathname + window.location.hash;
      window.history.replaceState(window.history.state, '', cleanUrl);
    }

    let cancelled = false;
    async function bootstrap() {
      try {
        const [sessionUser, authCfg, activeStaffSession] = await Promise.all([
          fetchCurrentUser().catch(() => null),
          fetchAuthConfig().catch(() => ({
            googleConfigured: false,
            clientIdConfigured: false,
            googleClientId: null,
          })),
          fetchStaffSession().catch(() => null),
        ]);

        if (cancelled) return;
        setGoogleConfigured(authCfg.googleConfigured);
        setStaffSession(activeStaffSession);

        if (sessionUser) {
          setUser(sessionUser);
          setHasPlayedIntro(true);
          setActiveHold(loadStoredActiveHold(sessionUser.id));

          const saved = loadSavedLocation(sessionUser.id);
          if (saved) {
            setUserLocation(saved);
            const restored = parseInitialScreenFromLocation();
            const guardedRestore =
              restored.jeevanSetuScreen === 'staff-portal' && !activeStaffSession
                ? { ...restored, jeevanSetuScreen: 'staff-login' as InAppView }
                : restored;
            historyDepthRef.current = 0;
            replaceAppHistory(guardedRestore);
          }
        }
      } finally {
        if (!cancelled) {
          setIsBootstrapping(false);
        }
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [replaceAppHistory]);

  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      if (!user || !userLocation) return;

      historyDepthRef.current = Math.max(0, historyDepthRef.current - 1);
      const state = event.state as Partial<AppHistoryState> | null;

      if (state && state.jeevanSetuScreen) {
        const guardedScreen =
          state.jeevanSetuScreen === 'staff-portal' && !staffSession
            ? 'staff-login'
            : state.jeevanSetuScreen;
        applyHistoryState({
          jeevanSetuScreen: guardedScreen,
          selectedSpecialty: state.selectedSpecialty ?? 'all',
          searchQuery: state.searchQuery ?? '',
          selectedHospitalId: state.selectedHospitalId ?? null,
          selectedHospital: state.selectedHospital ?? null,
          detailPreselectedSpecialty:
            state.detailPreselectedSpecialty ?? state.selectedSpecialty ?? 'all',
        });
        return;
      }

      const parsed = parseInitialScreenFromLocation();
      applyHistoryState(
        parsed.jeevanSetuScreen === 'staff-portal' && !staffSession
          ? { ...parsed, jeevanSetuScreen: 'staff-login' }
          : parsed
      );
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [user, userLocation, staffSession, applyHistoryState]);

  const handleIntroComplete = useCallback(() => {
    setHasPlayedIntro(true);
  }, []);

  const handleGoogleLogin = () => {
    if (isAuthLoading) return;
    setAuthError(null);

    if (googleConfigured === false) {
      setAuthError(mapAuthErrorCode('oauth_not_configured'));
      return;
    }

    setIsAuthLoading(true);
    window.location.assign(getGoogleAuthUrl());
  };

  const handleLocationComplete = (location: UserLocation) => {
    if (user) {
      saveUserLocation(user.id, location);
    }
    setUserLocation(location);
    historyDepthRef.current = 0;
    replaceAppHistory({
      jeevanSetuScreen: 'triage',
      selectedSpecialty: 'all',
      searchQuery: '',
      selectedHospitalId: null,
      selectedHospital: null,
      detailPreselectedSpecialty: 'all',
    });
  };

  const handleUpdateActiveLocation = (updated: UserLocation) => {
    if (user) {
      saveUserLocation(user.id, updated);
    }
    setUserLocation(updated);
  };

  const handleSetActiveHold = useCallback(
    (hold: ActiveBedHold) => {
      if (user) {
        saveStoredActiveHold(user.id, hold);
      }
      setHoldExpiredNotice(null);
      setActiveHold(hold);
      setHoldRefreshKey((prev) => prev + 1);
    },
    [user]
  );

  const handleReleaseActiveHold = useCallback(
    async (isExpiry = false) => {
      if (!activeHold) return;
      try {
        await releaseHospitalBed(activeHold.hospitalId, activeHold.bedId, {
          lat: userLocation?.lat,
          lng: userLocation?.lng,
        });
      } catch {
        // Clear client hold cleanly even if server already expired it
      } finally {
        if (user) {
          saveStoredActiveHold(user.id, null);
        }
        setActiveHold(null);
        setHoldRefreshKey((prev) => prev + 1);
        if (isExpiry) {
          setHoldExpiredNotice(
            `Hold Expired — Bed ${activeHold.bedId} at ${activeHold.hospitalName} was automatically released.`
          );
        }
      }
    },
    [activeHold, user, userLocation?.lat, userLocation?.lng]
  );

  const handleHoldAllocated = useCallback(
    (allocatedBedId: string) => {
      if (activeHold && activeHold.bedId === allocatedBedId) {
        if (user) {
          saveStoredActiveHold(user.id, null);
        }
        setActiveHold(null);
      }
      setHoldRefreshKey((prev) => prev + 1);
    },
    [activeHold, user]
  );

  const handleSidebarNavigate = (target: SidebarNavKey) => {
    if (target === 'staff-portal') {
      const nextView: InAppView = staffSession ? 'staff-portal' : 'staff-login';
      if (activeView === nextView) return;
      pushAppHistory({
        jeevanSetuScreen: nextView,
        selectedSpecialty: 'all',
        searchQuery: '',
        selectedHospitalId: null,
        selectedHospital: null,
        detailPreselectedSpecialty: 'all',
      });
      return;
    }

    if (target === activeView) return;
    pushAppHistory({
      jeevanSetuScreen: target,
      selectedSpecialty: target === 'dashboard' ? selectedSpecialty : 'all',
      searchQuery: target === 'dashboard' ? searchQuery : '',
      selectedHospitalId: null,
      selectedHospital: null,
      detailPreselectedSpecialty: selectedSpecialty,
    });
  };

  const handleStaffLoginSuccess = (session: StaffSession) => {
    setStaffSession(session);
    setStaffAuthNotice(null);
    replaceAppHistory({
      jeevanSetuScreen: 'staff-portal',
      selectedSpecialty: 'all',
      searchQuery: '',
      selectedHospitalId: null,
      selectedHospital: null,
      detailPreselectedSpecialty: 'all',
    });
  };

  const handleStaffLogout = async (notice?: string) => {
    try {
      await logoutHospitalStaff();
    } finally {
      setStaffSession(null);
      setStaffAuthNotice(
        notice || 'You have been signed out of the Hospital Staff Portal safely.'
      );
      replaceAppHistory({
        jeevanSetuScreen: 'staff-login',
        selectedSpecialty: 'all',
        searchQuery: '',
        selectedHospitalId: null,
        selectedHospital: null,
        detailPreselectedSpecialty: 'all',
      });
    }
  };

  const handleStaffSessionExpired = useCallback(
    (message?: string) => {
      setStaffSession(null);
      setStaffAuthNotice(
        message || 'Your hospital staff session has expired. Please sign in again.'
      );
      replaceAppHistory({
        jeevanSetuScreen: 'staff-login',
        selectedSpecialty: 'all',
        searchQuery: '',
        selectedHospitalId: null,
        selectedHospital: null,
        detailPreselectedSpecialty: 'all',
      });
    },
    [replaceAppHistory]
  );

  const handleNavigateToDashboard = ({
    specialty = 'all',
    searchQuery: nextSearchQuery = '',
  }: {
    specialty?: SpecialtyKey | 'all';
    searchQuery?: string;
  }) => {
    pushAppHistory({
      jeevanSetuScreen: 'dashboard',
      selectedSpecialty: specialty,
      searchQuery: nextSearchQuery,
      selectedHospitalId: null,
      selectedHospital: null,
      detailPreselectedSpecialty: specialty,
    });
  };

  const handleSelectHospital = (
    hospital: Hospital,
    activeSpecialty: SpecialtyKey | 'all',
    activeSearchQuery: string
  ) => {
    const currentDashboardState: AppHistoryState = {
      jeevanSetuScreen: 'dashboard',
      selectedSpecialty: activeSpecialty,
      searchQuery: activeSearchQuery,
      selectedHospitalId: null,
      selectedHospital: null,
      detailPreselectedSpecialty: activeSpecialty,
    };
    window.history.replaceState(
      currentDashboardState,
      '',
      buildHashForScreen(currentDashboardState)
    );

    pushAppHistory({
      jeevanSetuScreen: 'hospital-detail',
      selectedSpecialty: activeSpecialty,
      searchQuery: activeSearchQuery,
      selectedHospitalId: hospital.hospitalId,
      selectedHospital: hospital,
      detailPreselectedSpecialty: activeSpecialty,
    });
  };

  const handleOpenHospitalById = (hospitalId: string) => {
    pushAppHistory({
      jeevanSetuScreen: 'hospital-detail',
      selectedSpecialty,
      searchQuery,
      selectedHospitalId: hospitalId,
      selectedHospital: null,
      detailPreselectedSpecialty: activeHold?.specialty || 'all',
    });
  };

  const handleOpenFamilyAssistance = () => {
    pushAppHistory({
      jeevanSetuScreen: 'family-assistance',
      selectedSpecialty,
      searchQuery,
      selectedHospitalId: null,
      selectedHospital: null,
      detailPreselectedSpecialty: selectedSpecialty,
    });
  };

  const handleBackWithFallback = (fallbackView: InAppView) => {
    if (historyDepthRef.current > 0) {
      window.history.back();
      return;
    }
    replaceAppHistory({
      jeevanSetuScreen: fallbackView,
      selectedSpecialty: fallbackView === 'dashboard' ? selectedSpecialty : 'all',
      searchQuery: fallbackView === 'dashboard' ? searchQuery : '',
      selectedHospitalId: null,
      selectedHospital: null,
      detailPreselectedSpecialty: selectedSpecialty,
    });
  };

  const handleSignOut = async () => {
    try {
      await Promise.all([logoutSession(), logoutHospitalStaff()]);
    } finally {
      if (user) {
        saveStoredActiveHold(user.id, null);
      }
      historyDepthRef.current = 0;
      window.history.replaceState({}, '', window.location.pathname);
      setUser(null);
      setStaffSession(null);
      setStaffAuthNotice(null);
      setUserLocation(null);
      setActiveHold(null);
      setHoldExpiredNotice(null);
      setActiveView('triage');
      setSelectedSpecialty('all');
      setSearchQuery('');
      setSelectedHospitalId(null);
      setSelectedHospital(null);
      setIsAuthLoading(false);
    }
  };

  if (isBootstrapping) {
    return (
      <div className="bg-jeevan-atmosphere flex min-h-dvh items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-3 border-[#1F8A7E]/25 border-t-[#1F8A7E]" />
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      {!user ? (
        <AnimatePresence mode="wait">
          <motion.div
            key="landing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
          >
            <LandingScreen
              hasPlayedIntro={hasPlayedIntro}
              onIntroComplete={handleIntroComplete}
              onGoogleLogin={handleGoogleLogin}
              isAuthLoading={isAuthLoading}
              authError={authError}
              onDismissError={() => setAuthError(null)}
              googleConfigured={googleConfigured}
            />
          </motion.div>
        </AnimatePresence>
      ) : !userLocation ? (
        <AnimatePresence mode="wait">
          <motion.div
            key="welcome"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
          >
            <WelcomeScreen
              user={user}
              onSignOut={() => void handleSignOut()}
              onLocationComplete={handleLocationComplete}
            />
          </motion.div>
        </AnimatePresence>
      ) : (
        <div className="flex min-h-dvh flex-col">
          <ActiveBedHoldBanner
            activeHold={activeHold}
            expiredNotice={holdExpiredNotice}
            onDismissExpiredNotice={() => setHoldExpiredNotice(null)}
            onReleaseHold={handleReleaseActiveHold}
            onOpenHospital={handleOpenHospitalById}
          />

          <SidebarLayout
            activeNav={mapViewToSidebarKey(activeView)}
            onNavigate={handleSidebarNavigate}
            user={user}
            location={userLocation}
            onEditLocation={() => setIsSidebarLocationModalOpen(true)}
            onSignOut={() => void handleSignOut()}
          >
            <AnimatePresence mode="wait">
              {activeView === 'triage' ? (
                <motion.div
                  key="triage"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.25 }}
                >
                  <TriageHubScreen
                    user={user}
                    location={userLocation}
                    onUpdateLocation={handleUpdateActiveLocation}
                    onSignOut={() => void handleSignOut()}
                    onNavigateToDashboard={handleNavigateToDashboard}
                    onOpenFamilyAssistance={handleOpenFamilyAssistance}
                    refreshTrigger={holdRefreshKey}
                  />
                </motion.div>
              ) : activeView === 'ambulance' ? (
                <motion.div
                  key="ambulance"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.25 }}
                >
                  <AmbulanceAssistanceScreen
                    location={userLocation}
                    activeHold={activeHold}
                    refreshTrigger={holdRefreshKey}
                    onBack={() => handleBackWithFallback('triage')}
                    onFindHospital={() => handleNavigateToDashboard({ specialty: 'all' })}
                    onOpenHospital={(hospital) => handleSelectHospital(hospital, 'all', '')}
                  />
                </motion.div>
              ) : activeView === 'staff-portal' && staffSession ? (
                <motion.div
                  key="staff-portal"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.25 }}
                >
                  <HospitalStaffPortalScreen
                    location={userLocation}
                    staffSession={staffSession}
                    onHoldAllocated={handleHoldAllocated}
                    onMetricsUpdated={() => setHoldRefreshKey((prev) => prev + 1)}
                    onStaffLogout={() => void handleStaffLogout()}
                    onSessionExpired={handleStaffSessionExpired}
                    refreshTrigger={holdRefreshKey}
                    onBack={() => handleBackWithFallback('triage')}
                  />
                </motion.div>
              ) : activeView === 'staff-register' ? (
                <motion.div
                  key="staff-register"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.25 }}
                >
                  <HospitalRegistrationScreen
                    onBackToLogin={() =>
                      pushAppHistory({
                        jeevanSetuScreen: 'staff-login',
                        selectedSpecialty: 'all',
                        searchQuery: '',
                        selectedHospitalId: null,
                        selectedHospital: null,
                        detailPreselectedSpecialty: 'all',
                      })
                    }
                  />
                </motion.div>
              ) : activeView === 'admin-portal' ? (
                <motion.div
                  key="admin-portal"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.25 }}
                >
                  <AdminPortalScreen
                    onBackToStaffLogin={() =>
                      pushAppHistory({
                        jeevanSetuScreen: 'staff-login',
                        selectedSpecialty: 'all',
                        searchQuery: '',
                        selectedHospitalId: null,
                        selectedHospital: null,
                        detailPreselectedSpecialty: 'all',
                      })
                    }
                  />
                </motion.div>
              ) : activeView === 'staff-login' || activeView === 'staff-portal' ? (
                <motion.div
                  key="staff-login"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.25 }}
                >
                  <HospitalStaffLoginScreen
                    onLoginSuccess={handleStaffLoginSuccess}
                    onOpenRegistration={() =>
                      pushAppHistory({
                        jeevanSetuScreen: 'staff-register',
                        selectedSpecialty: 'all',
                        searchQuery: '',
                        selectedHospitalId: null,
                        selectedHospital: null,
                        detailPreselectedSpecialty: 'all',
                      })
                    }
                    onOpenAdminPortal={() =>
                      pushAppHistory({
                        jeevanSetuScreen: 'admin-portal',
                        selectedSpecialty: 'all',
                        searchQuery: '',
                        selectedHospitalId: null,
                        selectedHospital: null,
                        detailPreselectedSpecialty: 'all',
                      })
                    }
                    onBack={() => handleBackWithFallback('triage')}
                    sessionNotice={staffAuthNotice}
                    onDismissNotice={() => setStaffAuthNotice(null)}
                  />
                </motion.div>
              ) : activeView === 'family-assistance' ? (
                <motion.div
                  key="family-assistance"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.25 }}
                >
                  <FamilyAssistanceScreen
                    user={user}
                    location={userLocation}
                    onBack={() => handleBackWithFallback('triage')}
                    onSignOut={() => void handleSignOut()}
                  />
                </motion.div>
              ) : activeView === 'hospital-detail' && selectedHospitalId ? (
                <motion.div
                  key={`hospital-${selectedHospitalId}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.25 }}
                >
                  <HospitalDetailScreen
                    user={user}
                    location={userLocation}
                    hospitalId={selectedHospitalId}
                    initialHospital={selectedHospital}
                    initialSpecialty={detailPreselectedSpecialty}
                    activeHold={activeHold}
                    onSetActiveHold={handleSetActiveHold}
                    onReleaseActiveHold={handleReleaseActiveHold}
                    refreshTrigger={holdRefreshKey}
                    onBackToHospitals={() => handleBackWithFallback('dashboard')}
                    onSignOut={() => void handleSignOut()}
                  />
                </motion.div>
              ) : (
                <motion.div
                  key="dashboard"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.25 }}
                >
                  <DashboardScreen
                    user={user}
                    location={userLocation}
                    onUpdateLocation={handleUpdateActiveLocation}
                    onSignOut={() => void handleSignOut()}
                    initialSpecialty={selectedSpecialty}
                    initialSearchQuery={searchQuery}
                    onBackToTriage={() => handleBackWithFallback('triage')}
                    onSelectHospital={handleSelectHospital}
                    onOpenFamilyAssistance={handleOpenFamilyAssistance}
                    refreshTrigger={holdRefreshKey}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </SidebarLayout>

          <LocationPermissionModal
            isOpen={isSidebarLocationModalOpen}
            onComplete={(updated) => {
              handleUpdateActiveLocation(updated);
              setIsSidebarLocationModalOpen(false);
            }}
            onClose={() => setIsSidebarLocationModalOpen(false)}
            canDismiss={true}
          />
        </div>
      )}
    </MotionConfig>
  );
}

export default App;
