/**
 * Returns color-coded border and subtle background tint classes based on available bed count:
 * - 0 to 2 beds: Red hue border + subtle red tint
 * - 3 to 4 beds: Yellow/amber hue border + subtle amber tint
 * - 5 or more beds: Green hue border + subtle green tint
 */
export function getBedBorderClass(available: number): string {
  if (available <= 2) {
    return 'border-2 border-red-400 bg-red-50/40 dark:border-red-500/75 dark:bg-red-950/45';
  }
  if (available <= 4) {
    return 'border-2 border-amber-400 bg-amber-50/40 dark:border-amber-500/75 dark:bg-amber-950/40';
  }
  return 'border-2 border-emerald-400 bg-emerald-50/40 dark:border-emerald-500/75 dark:bg-emerald-950/40';
}

export function getBedCountTextClass(available: number): string {
  if (available <= 2) {
    return 'text-red-700 dark:text-red-300';
  }
  if (available <= 4) {
    return 'text-amber-700 dark:text-amber-300';
  }
  return 'text-emerald-700 dark:text-emerald-300';
}
