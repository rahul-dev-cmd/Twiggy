'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { login } from '@/lib/auth';
import { PrimaryAuthButton } from './AuthButton';
import { AuthInput } from './AuthInput';
import { AuthLayout } from './AuthLayout';
import { StatusBanner, type StatusBannerState } from './StatusBanner';

interface FieldErrors {
  email?: string;
  password?: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusBanner, setStatusBanner] = useState<StatusBannerState | null>(null);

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

    if (!password) {
      nextErrors.password = 'Please enter your password.';
    } else if (password.length < 8) {
      nextErrors.password = 'Password must be at least 8 characters.';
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
    const result = await login({ email, password });
    setIsSubmitting(false);

    if (result.ok) {
      router.push('/chat');
      return;
    }

    setStatusBanner({
      type: 'error',
      title: 'Log in failed',
      message: result.message,
    });
  };

  return (
    <AuthLayout
      heading="Welcome back!"
      description={
        <>
          Log in to continue your journey
          <br className="hidden sm:inline" /> and get things done.
        </>
      }
      animationKey="login"
    >
      <div className="text-center mb-6">
        <h2 className="text-[26px] md:text-[30px] font-extrabold text-[#37304F] tracking-tight leading-tight">
          Log in to your account
        </h2>
        <p className="mt-1.5 text-[14px] md:text-[15px] font-semibold text-[#6E677D]">
          We&apos;re happy to see you again! 💜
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

        <div className="pt-2">
          <PrimaryAuthButton isLoading={isSubmitting}>
            {isSubmitting ? 'Logging in...' : 'Log in'}
          </PrimaryAuthButton>
        </div>
      </form>

      <div className="mt-6 text-center text-[14px] font-semibold text-[#777181]">
        Don&apos;t have an account?{' '}
        <Link
          href="/signup"
          className="font-extrabold text-[#8F63CE] hover:text-[#764BB8] underline underline-offset-4 transition-colors"
        >
          Sign up
        </Link>
      </div>
    </AuthLayout>
  );
}
