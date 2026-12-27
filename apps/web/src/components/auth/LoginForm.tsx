'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { initiateGoogleOAuth, login, requestPasswordReset } from '@/lib/auth';
import { GoogleAuthButton, PrimaryAuthButton } from './AuthButton';
import { AuthInput } from './AuthInput';
import { AuthLayout } from './AuthLayout';
import { StatusBanner, type StatusBannerState } from './StatusBanner';

type LoginViewMode = 'login' | 'forgot';

interface FieldErrors {
  email?: string;
  password?: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginForm() {
  const router = useRouter();
  const [mode, setMode] = useState<LoginViewMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [statusBanner, setStatusBanner] = useState<StatusBannerState | null>(null);

  const switchView = (nextMode: LoginViewMode) => {
    setMode(nextMode);
    setErrors({});
    setStatusBanner(null);
    setShowPassword(false);
  };

  const clearFieldError = (field: keyof FieldErrors) => {
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (statusBanner) {
      setStatusBanner(null);
    }
  };

  const validate = (): boolean => {
    const nextErrors: FieldErrors = {};

    if (!email.trim()) {
      nextErrors.email = 'Please enter your email address.';
    } else if (!EMAIL_REGEX.test(email.trim())) {
      nextErrors.email = 'Please enter a valid email address.';
    }

    if (mode === 'login') {
      if (!password) {
        nextErrors.password = 'Please enter your password.';
      } else if (password.length < 8) {
        nextErrors.password = 'Password must be at least 8 characters.';
      }
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStatusBanner(null);
    if (!validate()) {
      return;
    }

    setIsSubmitting(true);

    if (mode === 'login') {
      const result = await login({ email, password });
      setIsSubmitting(false);

      if (result.ok) {
        router.push('/');
        return;
      }

      setStatusBanner({
        type: 'error',
        title: 'Log in failed',
        message: result.message,
      });
      return;
    }

    const result = await requestPasswordReset(email);
    setIsSubmitting(false);

    if (result.ok) {
      setStatusBanner({
        type: 'success',
        title: 'Reset link sent',
        message: result.data.message ?? 'Check your inbox for password reset instructions.',
      });
      return;
    }

    setStatusBanner({
      type: result.kind === 'unavailable' ? 'info' : 'error',
      title: result.kind === 'unavailable' ? 'Coming soon' : 'Could not send reset link',
      message: result.message,
    });
  };

  const handleGoogleAuth = async () => {
    setStatusBanner(null);
    setIsGoogleLoading(true);
    const result = await initiateGoogleOAuth(mode);
    setIsGoogleLoading(false);

    if (result.ok) {
      setStatusBanner({
        type: 'success',
        title: 'Redirecting to Google',
        message: 'Opening Google sign-in...',
      });
      return;
    }

    setStatusBanner({
      type: result.kind === 'unavailable' ? 'info' : 'error',
      title: result.kind === 'unavailable' ? 'Google sign-in unavailable' : 'Google sign-in error',
      message: result.message,
    });
  };

  const isForgot = mode === 'forgot';

  return (
    <AuthLayout
      heading={isForgot ? 'Reset password' : 'Welcome back!'}
      description={
        isForgot ? (
          <>
            No worries—enter your email and we&apos;ll send
            <br className="hidden sm:inline" /> you reset instructions.
          </>
        ) : (
          <>
            Log in to continue your journey
            <br className="hidden sm:inline" /> and get things done.
          </>
        )
      }
      animationKey={mode}
    >
      {isForgot && (
        <button
          type="button"
          onClick={() => switchView('login')}
          className="inline-flex items-center gap-1.5 text-[13.5px] font-bold text-[#777181] hover:text-[#A77ADB] transition-colors mb-4 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Log in
        </button>
      )}

      <div className="text-center mb-6">
        <h2 className="text-[26px] md:text-[30px] font-extrabold text-[#37304F] tracking-tight leading-tight">
          {isForgot ? 'Reset your password' : 'Log in to your account'}
        </h2>
        <p className="mt-1.5 text-[14px] md:text-[15px] font-semibold text-[#6E677D]">
          {isForgot
            ? "We'll send a reset link to your inbox. 💜"
            : "We're happy to see you again! 💜"}
        </p>
      </div>

      {statusBanner && <StatusBanner status={statusBanner} />}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <AuthInput
          id="email"
          label="Email address"
          type="email"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            clearFieldError('email');
          }}
          placeholder="Enter your email"
          icon={Mail}
          error={errors.email}
          autoComplete="email"
        />

        {!isForgot && (
          <div>
            <AuthInput
              id="password"
              label="Password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                clearFieldError('password');
              }}
              placeholder="Enter your password"
              icon={Lock}
              error={errors.password}
              autoComplete="current-password"
              rightElement={
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="p-1.5 rounded-lg text-[#9D95AA] hover:text-[#8E61CC] hover:bg-[#F3ECFB] transition-colors cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-[18px] h-[18px]" />
                  ) : (
                    <Eye className="w-[18px] h-[18px]" />
                  )}
                </button>
              }
            />

            <div className="flex justify-end mt-2">
              <button
                type="button"
                onClick={() => switchView('forgot')}
                className="text-[13.5px] font-bold text-[#8F63CE] hover:text-[#764BB8] hover:underline transition-colors cursor-pointer"
              >
                Forgot your password?
              </button>
            </div>
          </div>
        )}

        <div className="pt-1.5">
          <PrimaryAuthButton isLoading={isSubmitting}>
            {isForgot
              ? isSubmitting
                ? 'Sending link...'
                : 'Send reset link'
              : isSubmitting
                ? 'Logging in...'
                : 'Log in'}
          </PrimaryAuthButton>
        </div>
      </form>

      {!isForgot && (
        <>
          <div className="relative flex items-center my-5">
            <div className="flex-grow border-t border-[#EAE3F1]" />
            <span className="px-4 text-[13px] font-bold text-[#777181]">or</span>
            <div className="flex-grow border-t border-[#EAE3F1]" />
          </div>

          <GoogleAuthButton onClick={handleGoogleAuth} isLoading={isGoogleLoading} />
        </>
      )}

      <div className="mt-6 text-center text-[14px] font-semibold text-[#777181]">
        {isForgot ? (
          <>
            Remember your password?{' '}
            <button
              type="button"
              onClick={() => switchView('login')}
              className="font-extrabold text-[#8F63CE] hover:text-[#764BB8] underline underline-offset-4 transition-colors cursor-pointer"
            >
              Log in
            </button>
          </>
        ) : (
          <>
            Don&apos;t have an account?{' '}
            <Link
              href="/signup"
              className="font-extrabold text-[#8F63CE] hover:text-[#764BB8] underline underline-offset-4 transition-colors"
            >
              Sign up
            </Link>
          </>
        )}
      </div>
    </AuthLayout>
  );
}
