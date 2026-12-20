import { Moon, Sun } from '@phosphor-icons/react';
import { useTheme } from '../context/ThemeContext';

interface ThemeToggleButtonProps {
  compact?: boolean;
  variant?: 'pill' | 'sidebar';
  className?: string;
}

export function ThemeToggleButton({
  compact = false,
  variant = 'pill',
  className = '',
}: ThemeToggleButtonProps) {
  const { isDark, toggleTheme } = useTheme();
  const label = isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode';

  if (variant === 'sidebar') {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={label}
        title={label}
        aria-pressed={isDark}
        className={`flex min-h-[42px] w-full items-center justify-between gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-soft)] px-3 py-2 text-left text-xs font-semibold text-[var(--text-primary)] transition hover:border-[#1F8A7E]/50 hover:bg-[var(--bg-surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer ${className}`}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          {isDark ? (
            <Moon weight="fill" className="h-4 w-4 shrink-0 text-[#7CE0D3]" aria-hidden="true" />
          ) : (
            <Sun weight="fill" className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
          )}
          <span className="truncate">{isDark ? 'Dark Mode' : 'Light Mode'}</span>
        </span>

        <span
          aria-hidden="true"
          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
            isDark ? 'bg-[#1F8A7E]' : 'bg-slate-300'
          }`}
        >
          <span
            className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
              isDark ? 'translate-x-[18px]' : 'translate-x-[3px]'
            }`}
          />
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      aria-pressed={isDark}
      className={`inline-flex items-center justify-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)] shadow-2xs transition hover:border-[var(--accent-teal)] hover:bg-[var(--bg-surface-muted)] dark:border-white dark:bg-white dark:text-[#0B2545] dark:shadow-sm dark:hover:border-white dark:hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer ${
        compact ? 'h-8 w-8 p-0' : 'px-3 py-1.5'
      } ${className}`}
    >
      {isDark ? (
        <Moon weight="fill" className="h-4 w-4 shrink-0 text-[#0B2545]" aria-hidden="true" />
      ) : (
        <Sun weight="fill" className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
      )}
      {!compact && (
        <span className="hidden sm:inline">{isDark ? 'Dark' : 'Light'}</span>
      )}
    </button>
  );
}
