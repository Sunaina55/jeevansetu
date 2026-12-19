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

export interface SelectedHoldLodge {
  lodgeId: string;
  name: string;
  type: string;
  address?: string;
  distanceMeters: number;
  pricePerNight: number;
  phone: string;
  lat: number;
  lng: number;
  mapsUrl: string;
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
  selectedLodge?: SelectedHoldLodge | null;
}

export interface Lodge {
  lodgeId: string;
  hospitalId: string;
  name: string;
  type: string;
  address?: string;
  distanceMeters: number;
  distanceKm?: number;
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

export interface RegisteredHospitalOption {
  hospitalId: string;
  hospitalName: string;
  address: string;
  location: {
    lat: number;
    lng: number;
    city: string;
  };
  status: 'ACTIVE' | 'SUSPENDED' | 'PENDING';
}

export interface AuthenticatedStaffHospital extends RegisteredHospitalOption {
  uniqueHospitalId: string;
  phone: string;
}

export interface HospitalStaffUser {
  staffId: string;
  name: string;
  email: string;
  username: string;
  hospitalId: string;
  role: 'ADMIN' | 'RECEPTION' | 'COORDINATOR';
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  lastLoginAt: string | null;
}

export interface StaffSession {
  staff: HospitalStaffUser;
  hospital: AuthenticatedStaffHospital;
  expiresAt: string | null;
}

export interface StaffAdminContact {
  email: string;
  phone: string;
}

export interface StaffLoginPayload {
  hospitalName: string;
  uniqueHospitalId: string;
  identifier: string;
  password: string;
}

export type ApplicationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface UploadedDocument {
  category: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt?: string;
  storageKey?: string;
  dataUrl?: string;
}

export interface HospitalApplication {
  applicationId: string;
  hospitalName: string;
  hospitalType: string;
  registrationNumber: string;
  address: string;
  district: string;
  state: string;
  pinCode: string;
  coordinates: { lat: number; lng: number } | null;
  contactPerson: string;
  designation: string;
  officialEmail: string;
  contactNumber: string;
  documents: {
    registrationCertificate: UploadedDocument | null;
    governmentAuthorization: UploadedDocument | null;
    otherDocuments: UploadedDocument[];
  };
  initialStaffEmail: string;
  initialStaffName: string;
  status: ApplicationStatus;
  createdAt: string;
  updatedAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
  rejectionReason: string | null;
  approvedHospitalId: string | null;
  approvedUniqueHospitalId: string | null;
}

export interface HospitalRegistrationPayload {
  hospitalName: string;
  hospitalType: string;
  registrationNumber: string;
  address: string;
  district: string;
  state: string;
  pinCode: string;
  coordinates?: { lat: string; lng: string } | null;
  contactPerson: string;
  designation: string;
  officialEmail: string;
  contactNumber: string;
  initialStaffName: string;
  initialStaffEmail: string;
  password: string;
  confirmPassword: string;
  documents: {
    registrationCertificate: UploadedDocument | null;
    governmentAuthorization: UploadedDocument | null;
    otherDocuments: UploadedDocument[];
  };
}

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: 'PLATFORM_ADMIN';
}

export interface AdminSession {
  admin: AdminUser;
  expiresAt: string | null;
}

export interface ApplicationCounts {
  ALL: number;
  PENDING: number;
  APPROVED: number;
  REJECTED: number;
}

export type AppScreen =
  | 'landing'
  | 'welcome'
  | 'triage'
  | 'dashboard'
  | 'hospital_detail'
  | 'family_assistance'
  | 'ambulance'
  | 'staff_login'
  | 'staff_register'
  | 'staff_portal';
