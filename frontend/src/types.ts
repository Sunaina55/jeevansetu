export type SpecialtyKey = 'cardiac' | 'neuro' | 'trauma' | 'respiratory';
export type BedTypeKey = 'emergency' | 'icu' | 'normal';

export interface SpecialtyStatus {
  bedsAvailable: number;
  doctorsOnDuty: number;
  waiting?: number;
}

export interface BedTypeStatus {
  label: string;
  available: number;
  waiting: number;
}

export interface LockedBed {
  bedId: string;
  specialty?: SpecialtyKey | null;
  bedType?: BedTypeKey | null;
  lockedAt: string;
  expiresAt: string;
  status: 'LOCKED';
}

export interface AllocatedBed {
  bedId: string;
  specialty?: SpecialtyKey | null;
  bedType?: BedTypeKey | null;
  lockedAt?: string;
  allocatedAt: string;
  status: 'ALLOCATED';
}

export interface Hospital {
  hospitalId: string;
  name: string;
  address?: string;
  verified?: boolean;
  lat: number;
  lng: number;
  phone: string;
  receptionPhone?: string;
  availableBeds?: number;
  waitingBeds?: number;
  nextDischargeMins?: number;
  bedTypes?: Record<BedTypeKey, BedTypeStatus>;
  lockedBeds?: LockedBed[];
  allocatedBeds?: AllocatedBed[];
  lastUpdated: string;
  distanceKm?: number | null;
  specialties: Record<SpecialtyKey, SpecialtyStatus>;
}

export interface WaitlistResponse {
  token: string;
  position: number;
  targetKey: string;
  waitingCount: number;
  hospital: Hospital;
}

export interface ActiveBedHold {
  bedId: string;
  hospitalId: string;
  hospitalName: string;
  lat: number;
  lng: number;
  specialty?: SpecialtyKey | null;
  bedType?: BedTypeKey | null;
  label: string;
  expiresAt: string;
}

export interface Lodge {
  lodgeId: string;
  hospitalId: string;
  name: string;
  type: string;
  distanceMeters: number;
  pricePerNight: number;
  phone: string;
  lat: number;
  lng: number;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  givenName: string;
  familyName?: string;
  picture: string;
}

export interface AuthConfig {
  googleConfigured: boolean;
  clientIdConfigured: boolean;
  googleClientId: string | null;
}

export type LocationChoice = 'while_using' | 'all_the_time' | 'never';
export type LocationAccuracy = 'precise' | 'approximate';

export interface UserLocation {
  mode: 'gps' | 'manual';
  choice: LocationChoice;
  accuracy: LocationAccuracy;
  lat?: number;
  lng?: number;
  label: string;
  city?: string;
  area?: string;
  updatedAt: string;
}

export type SidebarNavKey =
  | 'triage'
  | 'dashboard'
  | 'ambulance'
  | 'family-assistance'
  | 'staff-portal';

export type AppScreen =
  | 'landing'
  | 'welcome'
  | 'triage'
  | 'dashboard'
  | 'hospital_detail'
  | 'family_assistance'
  | 'ambulance'
  | 'staff_portal';
