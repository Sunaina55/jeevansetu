import { useState } from 'react';
import { LogOut, MapPin } from 'lucide-react';
import type { AuthUser, UserLocation } from '../types';
import { JeevanSetuLogo } from './JeevanSetuLogo';

interface UserProfileHeaderProps {
  user: AuthUser;
  onSignOut: () => void;
  subtitle?: string;
  location?: UserLocation | null;
  onEditLocation?: () => void;
  containerClassName?: string;
}

export function UserProfileHeader({
  user,
  onSignOut,
  subtitle = "Let's set up your location so we can find nearby emergency hospitals and healthcare facilities.",
  location = null,
  onEditLocation,
  containerClassName = 'max-w-4xl',
}: UserProfileHeaderProps) {
  const [avatarFailed, setAvatarFailed] = useState(false);

  const initials = (user.name || user.email || 'J')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

  return (
    <header className="relative z-20 w-full border-b border-[#0B2545]/8 bg-white/90 backdrop-blur-md">
      <div className={`mx-auto flex ${containerClassName} flex-col gap-3.5 px-4 py-3.5 sm:px-6`}>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-3">
            <JeevanSetuLogo size="sm" />
            <span className="hidden rounded-full bg-[#1F8A7E]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#0F766E] sm:inline-flex">
              Emergency Network
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            {location && (
              <button
                type="button"
                onClick={onEditLocation}
                disabled={!onEditLocation}
                title={onEditLocation ? 'Change location' : location.label}
                className="inline-flex max-w-[230px] items-center gap-1.5 rounded-full border border-[#1F8A7E]/25 bg-[#F4FAF9] px-3 py-1.5 text-xs font-semibold text-[#0B2545] transition hover:border-[#1F8A7E] hover:bg-[#E7F5F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer disabled:cursor-default"
              >
                <MapPin className="h-3.5 w-3.5 shrink-0 text-[#1F8A7E]" aria-hidden="true" />
                <span className="truncate">{location.label}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#0B2545]/12 bg-white px-3.5 py-1.5 text-xs font-medium text-[#0B2545]/80 transition hover:border-[#0B2545]/25 hover:bg-[#F4F8FB] hover:text-[#0B2545] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Switch account</span>
            </button>
          </div>
        </div>

        <div className="flex items-start gap-3.5 sm:items-center sm:gap-4">
          {user.picture && !avatarFailed ? (
            <img
              src={user.picture}
              alt={`${user.name}'s profile`}
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailed(true)}
              className="h-12 w-12 shrink-0 rounded-full border-2 border-[#1F8A7E]/30 object-cover shadow-sm sm:h-14 sm:w-14"
            />
          ) : (
            <div
              aria-hidden="true"
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#0B2545] to-[#1F8A7E] text-base font-bold text-white shadow-sm sm:h-14 sm:w-14"
            >
              {initials}
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h1 className="font-display text-xl font-bold tracking-tight text-[#0B2545] sm:text-2xl">
                Welcome, {user.givenName || user.name}!
              </h1>
              {user.email && (
                <span className="truncate rounded-full bg-[#1F8A7E]/10 px-2.5 py-0.5 text-xs font-medium text-[#0F766E]">
                  {user.email}
                </span>
              )}
            </div>
            <p className="mt-1 text-sm leading-relaxed text-[#334E68] sm:text-[15px]">{subtitle}</p>
          </div>
        </div>
      </div>
    </header>
  );
}
