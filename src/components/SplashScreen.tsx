import React, { useCallback, useEffect, useRef } from 'react';
import { useI18n } from '../i18n/LanguageContext';

interface SplashScreenProps {
  onComplete: () => void;
}

const SPLASH_DURATION_MS = 3000;

export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  const { t } = useI18n();
  const completedRef = useRef(false);

  const finish = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    onComplete();
  }, [onComplete]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      finish();
    }, SPLASH_DURATION_MS);

    return () => {
      window.clearTimeout(timer);
    };
  }, [finish]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        e.preventDefault();
        finish();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [finish]);

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={t('splash.ariaLabel')}
      onClick={finish}
      className="splash-screen fixed inset-0 z-50 w-full h-[100dvh] bg-[#131922] flex flex-col items-center justify-center overflow-hidden cursor-pointer select-none focus:outline-none px-6"
    >
      {/* Subtle monochrome radial #1E2733 glow over #131922 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(58,63,69,0.45)_0%,rgba(31,35,40,0.96)_72%)]"
      />

      <div className="relative flex flex-col items-center text-center max-w-xs">
        {/* Slow-motion scale/fade-in built-in SVG emblem */}
        <div className="relative w-32 h-32 flex items-center justify-center">
          <div
            aria-hidden="true"
            className="splash-ring-animate absolute inset-0 rounded-2xl border border-[#2B3644] bg-[#1E2733] shadow-2xl"
          />
          <svg
            viewBox="0 0 96 96"
            className="splash-logo-animate relative w-24 h-24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            {/* Outer industrial processor frame */}
            <rect
              x="20"
              y="20"
              width="56"
              height="56"
              rx="10"
              fill="#131922"
              stroke="#A7B0BC"
              strokeWidth="2.5"
            />
            {/* Processor pins */}
            <path
              d="M34 12V20M48 12V20M62 12V20M34 76V84M48 76V84M62 76V84M12 34H20M12 48H20M12 62H20M76 34H84M76 48H84M76 62H84"
              stroke="#A7B0BC"
              strokeOpacity="0.8"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            {/* Built-in Ladder Logic rail + NO contact + Output coil symbol */}
            <path
              d="M28 34V62M68 34V62M28 48H38M46 48H52M60 48H68"
              stroke="#A7B0BC"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            {/* NO contact bars */}
            <path
              d="M38 41V55M46 41V55"
              stroke="#E8EAED"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            {/* Output coil arcs */}
            <path
              d="M54 41C51 44.5 51 51.5 54 55M58 41C61 44.5 61 51.5 58 55"
              stroke="#FFFFFF"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            {/* Monochrome status indicator pin */}
            <circle cx="67" cy="29" r="2.6" fill="#E8EAED" />
          </svg>
        </div>

        {/* App brand title fading up smoothly after the emblem */}
        <div className="splash-text-animate mt-6 space-y-1.5">
          <h1 dir="ltr" className="text-xl font-bold tracking-tight text-white">
            SIMATIC LAD Studio Mobile
          </h1>
          <p className="text-xs font-mono text-[#A7B0BC] tracking-wide">
            {t('splash.subtitle')}
          </p>
        </div>
      </div>

    </div>
  );
};
