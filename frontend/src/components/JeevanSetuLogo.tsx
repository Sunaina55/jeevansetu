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
          viewBox="0 0 364 114"
          role="img"
          aria-label="JeevanSetu"
          className={`${SIZE_CLASSES[size]} h-auto select-none overflow-visible`}
        >
          {/* Curved bridge arch & 5 suspension pillars above "Setu" */}
          <g fill="#2E8B7D">
            <path d="M174 47 Q264 -1 334 41 L326 42 Q262 14 174 47 Z" />
            <rect x="225" y="29" width="5.5" height="17" rx="1.8" />
            <rect x="242" y="24" width="5.5" height="22" rx="1.8" />
            <rect x="260" y="22" width="5.5" height="31" rx="1.8" />
            <rect x="278" y="23" width="5.5" height="30" rx="1.8" />
            <rect x="296" y="26" width="5.5" height="23" rx="1.8" />
          </g>

          {/* Wordmark: "Jeevan" adapts to theme, "Setu" stays teal-green */}
          <text
            x="10"
            y="95"
            fontFamily="'Plus Jakarta Sans', 'Inter', system-ui, -apple-system, sans-serif"
            fontSize="60"
            fontWeight="800"
            letterSpacing="-2"
          >
            <tspan
              className={
                variant === 'on-dark'
                  ? 'fill-white'
                  : 'fill-[#0B2545] transition-colors duration-200 dark:fill-white'
              }
            >
              Jeevan
            </tspan>
            <tspan fill="#2E8B7D">Setu</tspan>
          </text>
        </svg>
      </motion.div>
    </div>
  );
}
