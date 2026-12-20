import { useEffect, useState } from 'react';
import { RavenLogo } from './RavenLogo';

export const RAVEN_APP_IMAGE_URL =
  '/assets/aistudio/file_000000005398821087341e85ba02fde3_b5b6d267.png';

interface SplashScreenProps {
  isReady: boolean;
  onFinish: () => void;
}

export function SplashScreen({ isReady, onFinish }: SplashScreenProps) {
  const [imageLoaded, setImageLoaded] = useState(true);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    if (!isReady) return;
    const minTimer = setTimeout(() => {
      setExiting(true);
    }, 1050);
    return () => clearTimeout(minTimer);
  }, [isReady]);

  useEffect(() => {
    if (!exiting) return;
    const doneTimer = setTimeout(() => {
      onFinish();
    }, 320);
    return () => clearTimeout(doneTimer);
  }, [exiting, onFinish]);

  return (
    <div
      dir="rtl"
      className={`fixed inset-0 z-50 bg-[#04060D] flex flex-col items-center justify-center p-6 transition-opacity duration-300 ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 42%, rgba(var(--raven-accent-rgb), var(--raven-glow-opacity)), rgba(15,23,42,0.15) 45%, transparent 72%)',
        }}
      />

      <div className="relative flex flex-col items-center text-center space-y-5 max-w-sm">
        <div
          className="relative w-44 h-44 sm:w-52 sm:h-52 rounded-3xl overflow-hidden bg-[#04060C] border border-violet-500/35 flex items-center justify-center p-1.5"
          style={{
            boxShadow: '0 0 60px -10px rgba(var(--raven-accent-rgb), 0.45)',
          }}
        >
          {imageLoaded ? (
            <img
              src={RAVEN_APP_IMAGE_URL}
              alt="RAVEN by NOVA AI"
              onError={() => setImageLoaded(false)}
              className="w-full h-full object-contain rounded-2xl select-none"
            />
          ) : (
            <RavenLogo size={96} animated />
          )}
        </div>

        <div className="space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-wider text-white">
            RAVEN
          </h1>
          <p className="text-xs font-medium tracking-[0.2em] text-violet-300 uppercase">
            by NOVA AI
          </p>
          <p className="text-sm text-slate-300 pt-1">«عقلك الثاني، بلا حدود»</p>
        </div>

        <div className="flex items-center gap-2 pt-2">
          <span className="w-2 h-2 rounded-full bg-violet-400 animate-pulse" />
          <span className="text-xs text-slate-400">جاري تهيئة مساحة العمل الذكية...</span>
        </div>

        <button
          type="button"
          onClick={() => {
            setExiting(true);
            onFinish();
          }}
          className="text-xs text-slate-500 hover:text-slate-300 transition-colors pt-1"
        >
          تخطي
        </button>
      </div>
    </div>
  );
}
