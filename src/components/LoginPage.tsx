import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  ScanLine,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { signInWithEmail, signInWithGoogle, signUpWithEmail } from '../firebase';

interface LoginPageProps {
  onContinueGuest: () => void;
}

type AuthMode = 'login' | 'signup';
type LoadingAction = 'email' | 'google' | null;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

function getFirebaseAuthErrorDetails(err: unknown, context: AuthMode | 'google'): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code: unknown }).code)
      : '';
  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
      ? String((err as { message: unknown }).message)
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Double-check your details or switch to Sign Up to create an account.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Switch to Sign In to log in.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method. Try signing in with email/password.';
    case 'auth/invalid-email':
      return 'That email address is not valid. Please enter a valid email (e.g., name@example.com).';
    case 'auth/weak-password':
      return 'Password is too weak. Please choose a password with at least 6 characters.';
    case 'auth/missing-password':
      return 'Please enter your password.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact support or use another account.';
    case 'auth/operation-not-allowed':
      return context === 'google'
        ? 'Google Sign-In is not enabled in Firebase Console (Authentication → Sign-in method → Google).'
        : 'Email/Password sign-in is not enabled in Firebase Console (Authentication → Sign-in method → Email/Password).';
    case 'auth/unauthorized-domain':
      return `Domain "${window.location.hostname}" is not authorized in Firebase Console (Authentication → Settings → Authorized domains).`;
    case 'auth/invalid-api-key':
    case 'auth/api-key-not-valid.-please-pass-a-valid-api-key.':
      return 'Firebase API key in firebase-applet-config.json is invalid or restricted.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Sign-in popup was closed before completing. Click "Continue with Google" to try again.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in popup. Allow popups for this site or sign in with email and password above.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts. Please wait a minute and try again.';
    case 'auth/network-request-failed':
      return 'Network error while reaching Firebase Authentication. Check your internet connection and retry.';
    default:
      return code
        ? `Authentication failed (${code}): ${rawMessage || 'Please try again.'}`
        : rawMessage || 'Unable to complete authentication right now. Please try again.';
  }
}

export const LoginPage: React.FC<LoginPageProps> = ({ onContinueGuest }) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loadingAction, setLoadingAction] = useState<LoadingAction>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    fullName?: string;
    email?: string;
    password?: string;
  }>({});

  const isSubmittingRef = useRef(false);
  const isLoading = loadingAction !== null;

  const switchMode = (nextMode: AuthMode) => {
    if (isLoading || isSubmittingRef.current) return;
    console.log('[SmartPack Auth] Switching auth mode to:', nextMode);
    setMode(nextMode);
    setErrorMsg(null);
    setFieldErrors({});
  };

  const handleEmailSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isLoading || isSubmittingRef.current) return;

    const trimmedEmail = email.trim();
    const trimmedName = fullName.trim();
    console.log('[SmartPack Auth] Email form submitted. Mode:', mode, 'Email:', trimmedEmail || '(empty)');

    setErrorMsg(null);
    const nextFieldErrors: { fullName?: string; email?: string; password?: string } = {};

    if (mode === 'signup' && !trimmedName) {
      nextFieldErrors.fullName = 'Please enter your name.';
    }
    if (!trimmedEmail) {
      nextFieldErrors.email = 'Please enter your email address.';
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      nextFieldErrors.email = 'Please enter a valid email address (e.g., name@example.com).';
    }
    if (!password) {
      nextFieldErrors.password = 'Please enter your password.';
    } else if (mode === 'signup' && password.length < 6) {
      nextFieldErrors.password = 'Password must be at least 6 characters.';
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      console.warn('[SmartPack Auth] Validation failed:', nextFieldErrors);
      setFieldErrors(nextFieldErrors);
      setErrorMsg(
        nextFieldErrors.email ||
          nextFieldErrors.password ||
          nextFieldErrors.fullName ||
          'Please check the highlighted fields.'
      );
      return;
    }

    setFieldErrors({});
    isSubmittingRef.current = true;
    setLoadingAction('email');
    console.log('[SmartPack Auth] Validation passed. Sending request to Firebase Auth...');

    try {
      if (mode === 'signup') {
        await signUpWithEmail(trimmedEmail, password, trimmedName);
      } else {
        await signInWithEmail(trimmedEmail, password);
      }
      console.log('[SmartPack Auth] Firebase Auth request succeeded; waiting for session redirect.');
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : 'unknown';
      console.error('[SmartPack Auth] Email auth error:', code, err);
      setErrorMsg(getFirebaseAuthErrorDetails(err, mode));
    } finally {
      isSubmittingRef.current = false;
      setLoadingAction(null);
    }
  };

  const handleGoogleSignIn = async () => {
    if (isLoading || isSubmittingRef.current) return;
    console.log('[SmartPack Auth] Google Sign-In button clicked');
    isSubmittingRef.current = true;
    setLoadingAction('google');
    setErrorMsg(null);
    setFieldErrors({});
    try {
      await signInWithGoogle();
      console.log('[SmartPack Auth] Google Sign-In completed; waiting for session redirect.');
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : 'unknown';
      console.error('[SmartPack Auth] Google Sign-In error:', code, err);
      setErrorMsg(getFirebaseAuthErrorDetails(err, 'google'));
    } finally {
      isSubmittingRef.current = false;
      setLoadingAction(null);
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
              Sign in to save your personal health profile, sync your daily sugar and sodium tracker, and inspect packaged food claims anywhere.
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

        {/* Right: Sign In / Sign Up Card */}
        <section className="lg:col-span-5 rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 flex flex-col justify-center gap-5 shadow-xs">
          <div className="space-y-2 text-center lg:text-left">
            <h2 className="text-2xl font-extrabold text-slate-900">
              {mode === 'login' ? 'Welcome back' : 'Create your account'}
            </h2>
            <p className="text-sm text-slate-600">
              {mode === 'login'
                ? 'Sign in with your email or Google account to get started.'
                : 'Sign up to sync your health profile and scan history.'}
            </p>
          </div>

          {/* Mode Toggle */}
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 border border-slate-200"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              disabled={isLoading}
              onClick={() => switchMode('login')}
              className={`min-h-[40px] rounded-lg text-sm font-bold transition-colors ${
                mode === 'login'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              disabled={isLoading}
              onClick={() => switchMode('signup')}
              className={`min-h-[40px] rounded-lg text-sm font-bold transition-colors ${
                mode === 'signup'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              Sign Up
            </button>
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

          {/* Email / Password Form */}
          <form onSubmit={(e) => void handleEmailSubmit(e)} noValidate className="space-y-3">
            {mode === 'signup' && (
              <div className="space-y-1">
                <label htmlFor="auth-name" className="block text-xs font-bold text-slate-700">
                  Full name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  disabled={isLoading}
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    if (fieldErrors.fullName) setFieldErrors((p) => ({ ...p, fullName: undefined }));
                  }}
                  placeholder="Alex Rivera"
                  className={`w-full min-h-[44px] px-3.5 rounded-xl border bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                    fieldErrors.fullName ? 'border-rose-400' : 'border-slate-300'
                  }`}
                />
                {fieldErrors.fullName && (
                  <p className="text-xs font-medium text-rose-600">{fieldErrors.fullName}</p>
                )}
              </div>
            )}

            <div className="space-y-1">
              <label htmlFor="auth-email" className="block text-xs font-bold text-slate-700">
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                disabled={isLoading}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
                }}
                placeholder="you@example.com"
                className={`w-full min-h-[44px] px-3.5 rounded-xl border bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                  fieldErrors.email ? 'border-rose-400' : 'border-slate-300'
                }`}
              />
              {fieldErrors.email && (
                <p className="text-xs font-medium text-rose-600">{fieldErrors.email}</p>
              )}
            </div>

            <div className="space-y-1">
              <label htmlFor="auth-password" className="block text-xs font-bold text-slate-700">
                Password
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  disabled={isLoading}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
                  }}
                  placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter your password'}
                  className={`w-full min-h-[44px] pl-3.5 pr-11 rounded-xl border bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                    fieldErrors.password ? 'border-rose-400' : 'border-slate-300'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {fieldErrors.password && (
                <p className="text-xs font-medium text-rose-600">{fieldErrors.password}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full min-h-[48px] px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] disabled:opacity-60 text-white font-bold text-base flex items-center justify-center gap-2 transition-all shadow-xs"
            >
              {loadingAction === 'email' && (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              )}
              <span>
                {loadingAction === 'email'
                  ? mode === 'signup'
                    ? 'Creating account...'
                    : 'Signing in...'
                  : mode === 'signup'
                  ? 'Create Account'
                  : 'Sign In'}
              </span>
            </button>
          </form>

          <div className="space-y-3">
            <div className="relative py-1 flex items-center">
              <div className="flex-grow border-t border-slate-200" />
              <span className="shrink-0 mx-3 text-xs font-semibold text-slate-400">or</span>
              <div className="flex-grow border-t border-slate-200" />
            </div>

            <button
              type="button"
              disabled={isLoading}
              onClick={() => void handleGoogleSignIn()}
              className="w-full min-h-[50px] px-5 rounded-2xl border border-slate-300 bg-white hover:bg-slate-50 active:scale-[0.99] disabled:opacity-60 text-slate-900 font-bold text-sm flex items-center justify-center gap-3 transition-all shadow-xs"
            >
              {loadingAction === 'google' ? (
                <Loader2 className="w-4 h-4 animate-spin text-emerald-600" aria-hidden="true" />
              ) : (
                <GoogleLogo />
              )}
              <span>
                {loadingAction === 'google' ? 'Signing in with Google...' : 'Continue with Google'}
              </span>
            </button>

            <button
              type="button"
              disabled={isLoading}
              onClick={() => {
                console.log('[SmartPack Auth] Continuing in guest mode (local only)');
                onContinueGuest();
              }}
              className="w-full min-h-[46px] px-5 rounded-2xl border border-emerald-200 bg-emerald-50/60 hover:bg-emerald-100/70 disabled:opacity-60 text-emerald-900 font-bold text-sm transition-colors"
            >
              Continue as Guest (Local Only)
            </button>
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-2 text-xs text-slate-500">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
              <span>Secure authentication powered by Firebase Auth</span>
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
