import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  ScanLine,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { signInWithGoogle } from '../firebase';

interface LoginPageProps {
  onContinueGuest: () => void;
}

const GoogleLogo: React.FC = () => (
  <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

export const LoginPage: React.FC<LoginPageProps> = ({ onContinueGuest }) => {
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    if (isLoading) return;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const credential = await signInWithGoogle();
      if (credential.user && !credential.user.emailVerified) {
        setErrorMsg(
          'Your Google account email is not verified. Cloud sync requires a verified email, or you can continue as a guest.'
        );
      }
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      console.error('[SmartPack Auth Error]', code || 'unknown', err);
      const host = typeof window !== 'undefined' ? window.location.hostname : '';

      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setErrorMsg('Sign-in popup was closed before completing. Click below to try again.');
      } else if (code === 'auth/popup-blocked') {
        setErrorMsg(
          'Your browser blocked the sign-in popup. Please allow popups for this site and try again, or continue as a guest.'
        );
      } else if (code === 'auth/unauthorized-domain') {
        setErrorMsg(
          `This domain (${host || 'current host'}) is not in Firebase Authorized Domains. Add it in Firebase Console → Authentication → Settings → Authorized domains, or continue as a guest.`
        );
      } else if (code === 'auth/operation-not-allowed') {
        setErrorMsg(
          'Google Sign-In is disabled in Firebase Authentication settings. Enable the Google provider in Firebase Console, or continue as a guest.'
        );
      } else if (code === 'auth/network-request-failed') {
        setErrorMsg(
          'Network error reaching Google sign-in servers. Check your internet connection and try again.'
        );
      } else if (code === 'auth/too-many-requests') {
        setErrorMsg('Too many sign-in attempts. Please wait a minute and try again.');
      } else if (code === 'auth/user-disabled') {
        setErrorMsg('This account has been disabled in Firebase Authentication.');
      } else if (code === 'auth/web-storage-unsupported') {
        setErrorMsg(
          'Browser storage/cookies are blocked, preventing Google Sign-In. Enable third-party cookies or continue as a guest.'
        );
      } else {
        setErrorMsg(
          `Unable to complete Google Sign-In${code ? ` (${code})` : ''}. You can retry or continue as a guest.`
        );
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between px-4 py-8 sm:py-12">
      <div className="w-full max-w-4xl mx-auto my-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Brand & Value Proposition */}
        <section className="lg:col-span-7 rounded-3xl border border-emerald-200 bg-white p-6 sm:p-8 flex flex-col justify-between gap-6 shadow-xs">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 text-emerald-700 font-extrabold text-xl">
              <ScanLine className="w-6 h-6 text-emerald-600" aria-hidden="true" />
              <span>SmartPack</span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 [text-wrap:balance]">
              Understand any food label in 5 seconds.
            </h1>

            <p className="text-base text-slate-600 leading-relaxed">
              Sign in with Google to save your personal health profile, sync your daily sugar and sodium tracker, and inspect packaged food claims anywhere.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <div className="rounded-2xl bg-emerald-50/70 border border-emerald-100 p-4 space-y-1.5">
              <ShieldCheck className="w-5 h-5 text-emerald-700" aria-hidden="true" />
              <div className="text-sm font-bold text-slate-900">Profile Verdict</div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Flags allergens, palm oil, and excess sugar for your diet.
              </p>
            </div>
            <div className="rounded-2xl bg-emerald-50/70 border border-emerald-100 p-4 space-y-1.5">
              <Eye className="w-5 h-5 text-emerald-700" aria-hidden="true" />
              <div className="text-sm font-bold text-slate-900">Lie Detector</div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Exposes front-of-pack hype against back-of-pack reality.
              </p>
            </div>
            <div className="rounded-2xl bg-emerald-50/70 border border-emerald-100 p-4 space-y-1.5">
              <Sparkles className="w-5 h-5 text-emerald-700" aria-hidden="true" />
              <div className="text-sm font-bold text-slate-900">Cloud Sync</div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Keeps your scan history and daily tracker across devices.
              </p>
            </div>
          </div>
        </section>

        {/* Right: Google Sign-In Card */}
        <section className="lg:col-span-5 rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 flex flex-col justify-center gap-6 shadow-xs">
          <div className="space-y-2 text-center lg:text-left">
            <h2 className="text-2xl font-extrabold text-slate-900">Welcome back</h2>
            <p className="text-sm text-slate-600">
              Sign in securely with your Google account to get started.
            </p>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-900 flex items-start gap-2.5"
            >
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              disabled={isLoading}
              onClick={() => void handleGoogleSignIn()}
              className="w-full min-h-[52px] px-5 rounded-2xl border border-slate-300 bg-white hover:bg-slate-50 active:scale-[0.99] disabled:opacity-60 text-slate-900 font-bold text-base flex items-center justify-center gap-3 transition-all shadow-xs"
            >
              <GoogleLogo />
              <span>{isLoading ? 'Signing in...' : 'Continue with Google'}</span>
            </button>

            <div className="relative py-2 flex items-center">
              <div className="flex-grow border-t border-slate-200" />
              <span className="shrink-0 mx-3 text-xs font-semibold text-slate-400">or</span>
              <div className="flex-grow border-t border-slate-200" />
            </div>

            <button
              type="button"
              onClick={onContinueGuest}
              className="w-full min-h-[48px] px-5 rounded-2xl border border-emerald-200 bg-emerald-50/60 hover:bg-emerald-100/70 text-emerald-900 font-bold text-sm transition-colors"
            >
              Continue as Guest (Local Only)
            </button>
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-2 text-xs text-slate-500">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
              <span>One-tap sign in powered by Google & Firebase Auth</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
              <span>Your health profile and scan history stay private to your account</span>
            </div>
          </div>
        </section>
      </div>

      <footer className="text-center text-xs text-slate-500 pt-6">
        Built for Hack Odyssey: SmartPack.
      </footer>
    </div>
  );
};
