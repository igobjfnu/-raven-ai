import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { ArrowLeft, Database, FileDown, ShieldCheck } from 'lucide-react';
import { auth, googleAuthProvider } from '../lib/firebase';
import { RavenLogo } from './RavenLogo';
import { RAVEN_APP_IMAGE_URL } from './SplashScreen';

export function AuthScreen() {
  const [isLoading, setIsLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const handleGoogleSignIn = async () => {
    setErrorText(null);
    setIsLoading(true);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user') {
        setErrorText('تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.');
      } else if (code === 'auth/popup-blocked') {
        setErrorText('يرجى السماح بفتح النوافذ المنبثقة لإتمام تسجيل الدخول بحساب Google.');
      } else {
        setErrorText('تعذر تسجيل الدخول حالياً. يرجى المحاولة مرة أخرى.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="min-h-dvh w-full bg-[#050811] raven-grid-bg text-slate-100 flex flex-col justify-between p-5 sm:p-8 overflow-y-auto raven-scroll"
    >
      {/* Top minimal brand bar */}
      <header className="w-full max-w-5xl mx-auto flex items-center justify-between gap-4 py-2">
        <div className="flex items-center gap-3 shrink-0">
          <RavenLogo size={34} />
          <div className="leading-tight">
            <span className="font-display text-lg font-bold tracking-wide text-white whitespace-nowrap block">
              RAVEN
            </span>
            <span className="text-[10px] text-violet-300 tracking-widest uppercase block">
              by NOVA AI
            </span>
          </div>
        </div>
        <span className="text-xs font-medium text-slate-400 whitespace-nowrap">
          «عقلك الثاني، بلا حدود»
        </span>
      </header>

      {/* Main centered authentication workspace */}
      <main className="w-full max-w-5xl mx-auto my-auto py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Brand & Value Context */}
        <section className="lg:col-span-7 space-y-6 text-right">
          <p className="text-xs font-medium text-violet-300">
            RAVEN by NOVA AI · مستقبل الذكاء بين يديك.
          </p>
          <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-bold text-white leading-[1.28] text-balance">
            <span className="text-violet-400">RAVEN</span> — مساعدك الذكي لكل شيء.
          </h1>
          <p className="text-base text-slate-300 leading-relaxed max-w-xl">
            عقلك الثاني، بلا حدود. ذكاء يفهمك ويتطور معك في المحادثات النصية والصوتية المباشرة، وقراءة الصور والملفات، وإنشاء المستندات وتحليل البيانات ومختبر البرمجة والذاكرة الذكية.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
            <div className="bg-[#0B1221]/90 border border-[#1B2B4B] rounded-xl p-4 space-y-2">
              <ShieldCheck className="w-5 h-5 text-violet-400" />
              <h2 className="text-sm font-semibold text-white">حساب مستقل وآمن</h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                سجل محادثات وذاكرة ومشروعات معزولة ومرتبطة بحسابك الشخصي.
              </p>
            </div>
            <div className="bg-[#0B1221]/90 border border-[#1B2B4B] rounded-xl p-4 space-y-2">
              <Database className="w-5 h-5 text-blue-400" />
              <h2 className="text-sm font-semibold text-white">حفظ سحابي فوري</h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                استعرض محادثاتك ومكتبتك وابحث فيها من أي جهاز وفي أي وقت.
              </p>
            </div>
            <div className="bg-[#0B1221]/90 border border-[#1B2B4B] rounded-xl p-4 space-y-2">
              <FileDown className="w-5 h-5 text-violet-400" />
              <h2 className="text-sm font-semibold text-white">تصدير مستندات حقيقية</h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                أنشئ وصدّر ملفات Word و Excel و PowerPoint و PDF و TXT فوراً.
              </p>
            </div>
          </div>
        </section>

        {/* Sign-in Card with Full Complete App Emblem Image */}
        <section className="lg:col-span-5">
          <div className="bg-[#0B1221] border border-[#1E2E4E] rounded-2xl p-6 sm:p-8 space-y-6 shadow-2xl shadow-violet-950/20">
            <div className="flex flex-col items-center text-center gap-4">
              <div className="w-36 h-36 sm:w-40 sm:h-40 rounded-2xl overflow-hidden bg-[#04060D] border border-violet-500/35 p-1 flex items-center justify-center">
                {!heroImgFailed ? (
                  <img
                    src={RAVEN_APP_IMAGE_URL}
                    alt="RAVEN by NOVA AI"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-contain rounded-xl"
                  />
                ) : (
                  <RavenLogo size={76} />
                )}
              </div>
              <div>
                <h2 className="font-display text-xl font-bold text-white">
                  الدخول إلى RAVEN
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  by NOVA AI · عقلك الثاني، بلا حدود
                </p>
              </div>
            </div>

            <div className="border-t border-[#192642] pt-5 space-y-4">
              <p className="text-sm text-slate-300 leading-relaxed">
                سجّل الدخول لإنشاء مساحة عملك أو استعادة سجل محادثاتك المحفوظ بأمان.
              </p>

              {errorText && (
                <div
                  role="alert"
                  className="bg-red-950/50 border border-red-800/70 rounded-xl px-4 py-3 text-xs text-red-200 leading-relaxed"
                >
                  {errorText}
                </div>
              )}

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={isLoading}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold text-sm flex items-center justify-center gap-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
              >
                {isLoading ? (
                  <span>جاري التحقق من الحساب...</span>
                ) : (
                  <>
                    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="currentColor"
                        d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                      />
                    </svg>
                    <span>تسجيل الدخول بحساب Google</span>
                    <ArrowLeft className="w-4 h-4 shrink-0" />
                  </>
                )}
              </button>
            </div>

            <p className="text-xs text-slate-500 text-center leading-relaxed">
              تُحفظ محادثاتك بشكل خاص داخل حسابك المرتبط بـ NOVA AI
            </p>
          </div>
        </section>
      </main>

      <footer className="w-full max-w-5xl mx-auto py-2 text-center sm:text-right text-xs text-slate-500">
        NOVA AI · RAVEN — ذكاء يفهمك ويتطور معك.
      </footer>
    </div>
  );
}
