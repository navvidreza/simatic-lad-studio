import React, { useCallback, useEffect, useRef } from 'react';

interface SplashScreenProps {
  onComplete: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const completedRef = useRef(false);
  const startedPlaybackRef = useRef(false);

  const finish = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    onComplete();
  }, [onComplete]);

  useEffect(() => {
    const video = videoRef.current;
    if (video) {
      video.muted = true;
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // Autoplay blocked or unsupported — fallback timer below handles transition cleanly.
        });
      }
    }

    // If the video fails to start playing quickly (e.g. headless browser or media load failure),
    // never leave the user stuck on the splash screen.
    const startGuardTimer = window.setTimeout(() => {
      if (!startedPlaybackRef.current) {
        finish();
      }
    }, 2000);

    // Absolute upper-bound fallback (~3s video + buffer) in case onEnded doesn't fire.
    const maxSafetyTimer = window.setTimeout(() => {
      finish();
    }, 5500);

    return () => {
      window.clearTimeout(startGuardTimer);
      window.clearTimeout(maxSafetyTimer);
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
      aria-label="VARA opening splash — tap or click anywhere to skip to login"
      onClick={finish}
      className="fixed inset-0 z-50 w-full h-[100dvh] bg-[#060d16] flex items-center justify-center overflow-hidden cursor-pointer select-none focus:outline-none"
    >
      <video
        ref={videoRef}
        src="/assets/vara-splash.mp4"
        muted
        playsInline
        autoPlay
        preload="auto"
        onPlaying={() => {
          startedPlaybackRef.current = true;
        }}
        onTimeUpdate={() => {
          if ((videoRef.current?.currentTime ?? 0) > 0) {
            startedPlaybackRef.current = true;
          }
        }}
        onEnded={finish}
        onError={finish}
        className="w-full h-full max-h-[100dvh] object-contain pointer-events-none"
      />

      <div className="pointer-events-none absolute inset-x-0 bottom-6 flex justify-center px-4 pb-safe">
        <span className="px-3.5 py-1.5 rounded-lg bg-[#0b1523]/75 border border-slate-700/50 text-xs font-medium text-slate-300 tracking-wide">
          Tap anywhere to skip
        </span>
      </div>
    </div>
  );
};
