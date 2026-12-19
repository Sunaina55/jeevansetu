import { motion, useReducedMotion } from 'framer-motion';

interface JeevanSetuLogoProps {
  animated?: boolean;
  size?: 'hero' | 'md' | 'sm';
  variant?: 'default' | 'on-dark';
  onEntranceComplete?: () => void;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<JeevanSetuLogoProps['size']>, string> = {
  hero: 'w-60 sm:w-72 md:w-80',
  md: 'w-40 sm:w-44',
  sm: 'w-28 sm:w-32',
};

export function JeevanSetuLogo({
  animated = false,
  size = 'hero',
  variant = 'default',
  onEntranceComplete,
  className = '',
}: JeevanSetuLogoProps) {
  const prefersReducedMotion = useReducedMotion();
  const shouldAnimate = animated && !prefersReducedMotion;

  return (
    <div className={`relative inline-flex items-center justify-center ${className}`}>
      {/* Subtle ambient bloom aura synchronized with logo entrance */}
      {size === 'hero' && (
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-x-10 -inset-y-6 rounded-full"
          style={{
            background:
              'radial-gradient(circle at 50% 50%, rgba(58, 150, 133, 0.22) 0%, rgba(19, 64, 116, 0.12) 44%, rgba(255, 255, 255, 0) 74%)',
            filter: 'blur(20px)',
          }}
          initial={shouldAnimate ? { opacity: 0, scale: 0.72 } : { opacity: 0.55, scale: 1 }}
          animate={
            shouldAnimate
              ? { opacity: [0, 0.9, 0.55], scale: [0.72, 1.1, 1] }
              : { opacity: 0.55, scale: 1 }
          }
          transition={
            shouldAnimate
              ? { duration: 1.35, ease: [0.22, 1, 0.36, 1], times: [0, 0.6, 1] }
              : { duration: 0 }
          }
        />
      )}

      {/* Transparent SVG wordmark: dark navy "Jeevan" in Light Mode -> pure #FFFFFF in Dark Mode; teal-green "Setu" & bridge arch unchanged */}
      <motion.div
        className={`relative flex items-center justify-center ${
          size === 'hero' ? 'px-2 py-2' : ''
        }`}
        initial={
          shouldAnimate
            ? { opacity: 0, y: 44, scale: 0.96, filter: 'brightness(1.08)' }
            : { opacity: 1, y: 0, scale: 1, filter: 'brightness(1)' }
        }
        animate={{ opacity: 1, y: 0, scale: 1, filter: 'brightness(1)' }}
        transition={
          shouldAnimate
            ? {
                duration: 1.2,
                ease: [0.22, 1, 0.36, 1],
              }
            : { duration: 0 }
        }
        onAnimationComplete={() => {
          if (shouldAnimate && onEntranceComplete) {
            onEntranceComplete();
          }
        }}
      >
        <svg
          viewBox="0 0 372 118"
          role="img"
          aria-label="JeevanSetu"
          className={`${SIZE_CLASSES[size]} h-auto select-none overflow-visible`}
        >
          {/* Bold solid filled bridge arch & sturdy pillars above "Setu" */}
          <g fill="#2E8B7D">
            <path d="M164 49 Q262 -10 346 42 L332 45 Q260 12 175 49 Z" />
            <rect x="222" y="27" width="8.5" height="20" rx="2.5" />
            <rect x="241" y="21" width="8.5" height="26" rx="2.5" />
            <rect x="260" y="19" width="8.5" height="35" rx="2.5" />
            <rect x="279" y="20" width="8.5" height="34" rx="2.5" />
            <rect x="298" y="23" width="8.5" height="27" rx="2.5" />
          </g>

          {/* Wordmark: bolder, grounded weight; "Jeevan" adapts to theme, "Setu" stays teal-green */}
          <text
            x="10"
            y="98"
            fontFamily="'Plus Jakarta Sans', 'Inter', system-ui, -apple-system, sans-serif"
            fontSize="61"
            fontWeight="800"
            letterSpacing="-2"
            strokeLinejoin="round"
            paintOrder="stroke fill"
          >
            <tspan
              strokeWidth="1.5"
              className={
                variant === 'on-dark'
                  ? 'fill-white stroke-white'
                  : 'fill-[#0B2545] stroke-[#0B2545] transition-colors duration-200 dark:fill-white dark:stroke-white'
              }
            >
              Jeevan
            </tspan>
            <tspan fill="#2E8B7D" stroke="#2E8B7D" strokeWidth="1.5">
              Setu
            </tspan>
          </text>
        </svg>
      </motion.div>
    </div>
  );
}
