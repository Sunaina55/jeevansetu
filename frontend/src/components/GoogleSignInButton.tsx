import { CircleNotch } from '@phosphor-icons/react';

interface GoogleSignInButtonProps {
  onClick: () => void;
  isLoading?: boolean;
  disabled?: boolean;
}

export function GoogleSignInButton({
  onClick,
  isLoading = false,
  disabled = false,
}: GoogleSignInButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={isLoading || disabled}
      aria-busy={isLoading}
      className="group relative inline-flex min-h-[54px] w-full items-center justify-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-3.5 text-[15px] font-semibold text-[var(--text-primary)] shadow-[var(--shadow-card)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--accent-teal)]/50 hover:bg-[var(--bg-surface-soft)] hover:shadow-[var(--shadow-card-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] focus-visible:ring-offset-2 active:translate-y-0 disabled:pointer-events-none disabled:opacity-65 cursor-pointer"
    >
      {isLoading ? (
        <CircleNotch weight="bold" className="h-5 w-5 animate-spin text-[#1F8A7E]" aria-hidden="true" />
      ) : (
        <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.09.73-2.48 1.16-4.22 1.16-3.24 0-5.99-2.19-6.97-5.14H1.03v3.14C3.04 21.14 7.21 24 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.03 14.01c-.25-.73-.39-1.51-.39-2.31s.14-1.58.39-2.31V6.25H1.03A11.98 11.98 0 0 0 0 11.7c0 1.94.46 3.77 1.03 5.45l4-3.14Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.8 0 3.41.62 4.68 1.83l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.04 2.86 1.03 6.86l4 3.14c.98-2.95 3.73-5.25 6.97-5.25Z"
          />
        </svg>
      )}
      <span>{isLoading ? 'Connecting to Google...' : 'Continue with Google'}</span>
    </button>
  );
}
