import React, { useState } from 'react';
import {
  AlertCircle,
  Download,
  Eye,
  EyeOff,
  ExternalLink,
  Loader2,
} from 'lucide-react';
import {
  AppUser,
  loginWithEmailPassword,
  loginWithGoogle,
} from '../services/firebase';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { usePWAUpdate } from '../hooks/usePWAUpdate';

interface LoginPageProps {
  onLoginSuccess: (user: AppUser) => void;
  initialError?: string | null;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onLoginSuccess, initialError = null }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotNotice, setShowForgotNotice] = useState(false);

  const [error, setError] = useState<string | null>(initialError);
  const [isEmailProviderDisabled, setIsEmailProviderDisabled] = useState(false);
  const [loading, setLoading] = useState(false);

  const { isInstallable, install } = usePWAInstall();
  const { hasUpdate, isUpdating, applyUpdate } = usePWAUpdate({
    isCustomPresenter: true,
  });

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsEmailProviderDisabled(false);

    if (!email.trim() || !password) {
      setError('يرجى إدخال البريد الإلكتروني وكلمة المرور.');
      return;
    }

    try {
      setLoading(true);
      const user = await loginWithEmailPassword(email, password);
      onLoginSuccess(user);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'فشل تسجيل الدخول.';
      if (msg === 'AUTH_EMAIL_PROVIDER_DISABLED') {
        setIsEmailProviderDisabled(true);
        setError('مزود الدخول بالبريد الإلكتروني وكلمة المرور غير مفعل بعد في Firebase Console.');
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setIsEmailProviderDisabled(false);
    try {
      setLoading(true);
      const user = await loginWithGoogle();
      onLoginSuccess(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'فشل تسجيل الدخول عبر Google.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="login-page-font w-full h-screen overflow-x-auto overflow-y-hidden bg-[#F6F3FB] text-[#1F1840]"
    >
      <div className="min-w-[1000px] w-full h-screen relative flex flex-col items-center justify-center px-6 py-4 bg-[#F6F3FB] overflow-hidden">
        {/* Background Company Fleet Photograph with Light Purple Veil */}
        <img
          src={`${import.meta.env.BASE_URL}images/login.jpg`}
          alt=""
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover object-center opacity-30"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[#2D0184]/12"
        />

        {/* Centered Desktop Container */}
        <div className="relative z-10 w-[440px] flex flex-col">
          {/* App Update Bar (slides cleanly above card without pushing/covering fields) */}
          {hasUpdate && (
            <div
              role="status"
              aria-live="polite"
              className="login-update-slide mb-3 w-full h-[44px] rounded-[6px] bg-[#F4F0FB] border border-[#DDD6EE] px-3 flex items-center justify-between gap-2"
            >
              <span className="text-[13px] font-medium leading-[1.6] text-[#1F1840] truncate">
                يتوفر إصدار جديد من التطبيق
              </span>
              <button
                type="button"
                disabled={isUpdating}
                onClick={applyUpdate}
                className="h-[30px] px-3 rounded-[5px] bg-[#2D0184] hover:bg-[#5B33B8] disabled:opacity-65 text-white text-[13px] font-bold leading-[1.6] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                {isUpdating ? 'جارٍ التحديث...' : 'تحديث الآن'}
              </button>
            </div>
          )}

          {/* Solid White Card (no glassmorphism, 1px #DDD6EE border, very subtle shadow) */}
          <main
            aria-label="نموذج تسجيل الدخول"
            className="w-full bg-white border border-[#DDD6EE] rounded-[6px] shadow-[0_4px_16px_rgba(31,24,64,0.06)] overflow-hidden"
          >
            {/* Flat #2D0184 Header with Straight Edges & White Logo */}
            <header className="w-full bg-[#2D0184] px-8 py-3.5 flex flex-col items-center justify-center text-center">
              <img
                src={`${import.meta.env.BASE_URL}assets/aistudio/du__2__931024fd.png`}
                alt="شعار درة المنورة للنقليات"
                className="h-[54px] w-auto object-contain brightness-0 invert"
                referrerPolicy="no-referrer"
              />
              <p className="login-heading-font mt-1 text-[13px] font-bold leading-[1.6] text-white/95">
                درة المنورة للنقليات · مكتب التشغيل والعمليات
              </p>
            </header>

            {/* Form Body */}
            <div className="px-8 py-5">
              {/* Heading + Short Brand Orange Accent Line */}
              <div className="mb-4">
                <h1 className="login-heading-font text-[30px] font-bold leading-[1.6] text-[#1F1840]">
                  تسجيل الدخول
                </h1>
                <div className="w-10 h-[3px] bg-[#FC6801] mt-1" aria-hidden="true" />
              </div>

              <form onSubmit={handleLogin} className="flex flex-col gap-3" noValidate>
                {/* Email Field (no icon inside, LTR left-aligned, Tajawal 16px) */}
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="login-email"
                    className="text-[15px] font-medium leading-[1.6] text-[#1F1840]"
                  >
                    البريد الإلكتروني
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    dir="ltr"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@dmtc.sa"
                    className="w-full h-[44px] px-3.5 rounded-[6px] bg-white border border-[#DDD6EE] text-[#1F1840] text-[16px] font-normal leading-[1.6] text-left placeholder:text-[#9CA3AF] outline-none transition-[border-color,box-shadow] focus:border-[#2D0184] focus:shadow-[0_0_0_3px_rgba(45,1,132,0.12)]"
                    required
                  />
                </div>

                {/* Password Field (no lock icon inside, Tajawal 16px) */}
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="login-password"
                    className="text-[15px] font-medium leading-[1.6] text-[#1F1840]"
                  >
                    كلمة المرور
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full h-[44px] pr-3.5 pl-11 rounded-[6px] bg-white border border-[#DDD6EE] text-[#1F1840] text-[16px] font-normal leading-[1.6] placeholder:text-[#9CA3AF] outline-none transition-[border-color,box-shadow] focus:border-[#2D0184] focus:shadow-[0_0_0_3px_rgba(45,1,132,0.12)]"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                      className="w-[40px] h-[40px] absolute left-1 top-1/2 -translate-y-1/2 flex items-center justify-center rounded-[6px] text-[#5B5670] hover:text-[#1F1840] transition-colors cursor-pointer outline-none"
                    >
                      {showPassword ? (
                        <EyeOff className="w-[18px] h-[18px]" aria-hidden="true" />
                      ) : (
                        <Eye className="w-[18px] h-[18px]" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Remember Me & Forgot Password */}
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="remember-device"
                    className="inline-flex items-center gap-2 text-[14px] font-normal leading-[1.6] text-[#1F1840] cursor-pointer select-none"
                  >
                    {/* TODO: Wire remember-me checkbox to Firebase Auth setPersistence when persistence toggle logic is added */}
                    <input
                      id="remember-device"
                      type="checkbox"
                      className="w-4 h-4 rounded-[4px] border border-[#DDD6EE] accent-[#2D0184] cursor-pointer"
                    />
                    <span>تذكّرني على هذا الجهاز</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => setShowForgotNotice((prev) => !prev)}
                    className="text-[14px] font-medium leading-[1.6] text-[#2E76C1] hover:text-[#2D0184] hover:underline transition-colors cursor-pointer outline-none"
                  >
                    نسيت كلمة المرور؟
                  </button>
                </div>

                {/* Forgot Password Admin Notice */}
                {showForgotNotice && (
                  <div
                    role="note"
                    className="px-3 py-2 rounded-[6px] bg-[#F4F0FB] border border-[#DDD6EE] text-[#1F1840] text-[13px] font-normal leading-[1.6]"
                  >
                    تواصل مع مدير النظام لإعادة تعيين كلمة المرور
                  </div>
                )}

                {/* Error Alert Area */}
                {error && (
                  <div
                    role="alert"
                    aria-live="polite"
                    className="p-2.5 rounded-[6px] bg-[#FEF2F2] border border-[#FECACA] text-[#D92D20] text-[13px] font-medium flex flex-col gap-1 leading-[1.6]"
                  >
                    <div className="flex items-start gap-2">
                      <AlertCircle
                        className="w-4 h-4 shrink-0 text-[#D92D20] mt-0.5"
                        aria-hidden="true"
                      />
                      <span>{error}</span>
                    </div>
                    {isEmailProviderDisabled && (
                      <a
                        href="https://console.firebase.google.com/project/gen-lang-client-0104041039/authentication/providers"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[13px] font-medium text-[#2E76C1] hover:underline mr-6"
                      >
                        <span>فتح إعدادات Sign-in method في Firebase Console</span>
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                )}

                {/* Flat Primary Submit Button (#E85D04, Tajawal 700, 17px) */}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-[46px] rounded-[6px] bg-[#E85D04] hover:bg-[#D45500] disabled:opacity-65 disabled:cursor-not-allowed text-white font-bold text-[17px] leading-[1.6] shadow-none transition-colors cursor-pointer flex items-center justify-center gap-2 outline-none"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>جارٍ الدخول...</span>
                    </>
                  ) : (
                    <span>دخول</span>
                  )}
                </button>
              </form>

              {/* General Manager Google Sign-in Button (Tajawal 700, 17px) */}
              <div className="mt-2.5">
                <button
                  type="button"
                  onClick={handleGoogleLogin}
                  disabled={loading}
                  className="w-full h-[48px] rounded-[6px] bg-white border border-[#DDD6EE] hover:border-[#9B84D6] text-[#1F1840] text-[17px] font-bold leading-[1.6] disabled:opacity-50 transition-colors cursor-pointer flex items-center justify-center outline-none"
                >
                  دخول المدير العام عبر Google
                </button>
              </div>

              {/* Conditional Desktop PWA Install Button (Tajawal 700, 17px) */}
              {isInstallable && (
                <div className="mt-2.5">
                  <button
                    type="button"
                    onClick={() => void install()}
                    className="w-full h-[44px] rounded-[6px] bg-transparent border border-[#2D0184] hover:bg-[#2D0184]/[0.08] text-[#2D0184] text-[17px] font-bold leading-[1.6] transition-colors cursor-pointer flex items-center justify-center gap-2 outline-none"
                  >
                    <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>تثبيت التطبيق على الحاسوب</span>
                  </button>
                </div>
              )}

              {/* Single-Line Centered Footer (Tajawal 400, 13px, #5B5670, no background, no support email) */}
              <footer className="mt-3.5 pt-3 border-t border-[#E8E3F3] text-center">
                <p className="text-[13px] font-normal leading-[1.6] text-[#5B5670]">
                  للاستخدام الداخلي لموظفي الشركة · الإصدار{' '}
                  <span dir="ltr" className="inline-block">
                    v3.0
                  </span>
                </p>
              </footer>
            </div>
          </main>
        </div>
      </div>
    </div>
  );
};
