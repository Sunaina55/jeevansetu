import { motion, useReducedMotion } from 'framer-motion';

interface JeevanSetuLogoProps {
  animated?: boolean;
  size?: 'hero' | 'md' | 'sm';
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

      {/* Bright soft-white core ensures the uploaded logo blends seamlessly without hard edges */}
      <motion.div
        className={`relative flex items-center justify-center rounded-3xl ${
          size === 'hero' ? 'bg-white/95 px-6 py-4 shadow-[0_12px_42px_-12px_rgba(11,37,69,0.14)] ring-1 ring-[#0B2545]/5' : ''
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
        <img
          src="/logo.png"
          alt="JeevanSetu"
          width={754}
          height={284}
          draggable={false}
          className={`${SIZE_CLASSES[size]} h-auto select-none object-contain mix-blend-multiply`}
        />
      </motion.div>
    </div>
  );
}
