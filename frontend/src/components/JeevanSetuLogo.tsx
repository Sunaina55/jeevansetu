import { motion, useReducedMotion } from 'framer-motion';

interface JeevanSetuLogoProps {
  animated?: boolean;
  size?: 'hero' | 'md' | 'sm' | 'sidebar';
  variant?: 'default' | 'on-dark';
  onEntranceComplete?: () => void;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<JeevanSetuLogoProps['size']>, string> = {
  hero: 'w-60 sm:w-72 md:w-80',
  md: 'w-40 sm:w-44',
  sm: 'w-28 sm:w-32',
  sidebar: 'w-[180px] sm:w-[200px] max-w-full',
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
    <div className={`relative inline-flex shrink-0 items-center justify-center ${className}`}>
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

      {/* Original approved JeevanSetu logo image with transparent background (no card/backdrop).
          Light and dark variants share identical 730x166 dimensions, typography, bridge symbol, and spacing. */}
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
        {variant === 'on-dark' ? (
          <img
            src="/logo-dark.png"
            alt="JeevanSetu"
            width={730}
            height={166}
            draggable={false}
            className={`${SIZE_CLASSES[size]} block h-auto shrink-0 select-none object-contain`}
          />
        ) : (
          <>
            <img
              src="/logo-transparent.png"
              alt="JeevanSetu"
              width={730}
              height={166}
              draggable={false}
              className={`${SIZE_CLASSES[size]} block h-auto shrink-0 select-none object-contain dark:hidden`}
            />
            <img
              src="/logo-dark.png"
              alt="JeevanSetu"
              width={730}
              height={166}
              draggable={false}
              className={`${SIZE_CLASSES[size]} hidden h-auto shrink-0 select-none object-contain dark:block`}
            />
          </>
        )}
      </motion.div>
    </div>
  );
}
