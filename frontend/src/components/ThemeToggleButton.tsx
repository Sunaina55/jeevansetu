import { Moon, Sun } from '@phosphor-icons/react';
import { useTheme } from '../context/ThemeContext';

interface ThemeToggleButtonProps {
  compact?: boolean;
  className?: string;
}

export function ThemeToggleButton({
  compact = false,
  className = '',
}: ThemeToggleButtonProps) {
  const { isDark, toggleTheme } = useTheme();
  const label = isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode';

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
        <Sun weight="fill" className="h-4 w-4 shrink-0 text-[#0B2545]" aria-hidden="true" />
      ) : (
        <Moon weight="fill" className="h-4 w-4 shrink-0 text-[#134074]" aria-hidden="true" />
      )}
      {!compact && (
        <span className="hidden sm:inline">{isDark ? 'Light' : 'Dark'}</span>
      )}
    </button>
  );
}
