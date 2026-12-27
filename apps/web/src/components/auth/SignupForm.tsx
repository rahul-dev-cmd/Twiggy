'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { AlertCircle, Check, Eye, EyeOff, Lock, Mail, MapPin, User } from 'lucide-react';
import { CITIES, type City } from '@twiggy/shared';
import { initiateGoogleOAuth, signup } from '@/lib/auth';
import { GoogleAuthButton, PrimaryAuthButton } from './AuthButton';
import { AuthInput } from './AuthInput';
import { AuthLayout } from './AuthLayout';
import { AuthSelect } from './AuthSelect';
import { StatusBanner, type StatusBannerState } from './StatusBanner';

interface SignupFieldErrors {
  fullName?: string;
  email?: string;
  city?: string;
  password?: string;
  confirmPassword?: string;
  acceptedTerms?: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CITY_OPTIONS = CITIES.map((city) => ({ value: city, label: city }));

export function SignupForm() {
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState<City | ''>('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errors, setErrors] = useState<SignupFieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [statusBanner, setStatusBanner] = useState<StatusBannerState | null>(null);

  const clearFieldError = (field: keyof SignupFieldErrors) => {
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (statusBanner) {
      setStatusBanner(null);
    }
  };

  const validate = (): boolean => {
    const nextErrors: SignupFieldErrors = {};

    if (!fullName.trim()) {
      nextErrors.fullName = 'Please enter your full name.';
    } else if (fullName.trim().length < 2) {
      nextErrors.fullName = 'Name must be at least 2 characters.';
    }

    if (!email.trim()) {
      nextErrors.email = 'Please enter your email address.';
    } else if (!EMAIL_REGEX.test(email.trim())) {
      nextErrors.email = 'Please enter a valid email address.';
    }

    if (!city) {
      nextErrors.city = 'Please select your city.';
    }

    if (!password) {
      nextErrors.password = 'Please enter your password.';
    } else if (password.length < 8) {
      nextErrors.password = 'Password must be at least 8 characters.';
    }

    if (!confirmPassword) {
      nextErrors.confirmPassword = 'Please confirm your password.';
    } else if (confirmPassword !== password) {
      nextErrors.confirmPassword = 'Passwords do not match.';
    }

    if (!acceptedTerms) {
      nextErrors.acceptedTerms = 'Please agree to the Terms and Conditions to continue.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStatusBanner(null);
    if (!validate() || !city) {
      return;
    }

    setIsSubmitting(true);
    // confirmPassword and acceptedTerms are enforced strictly client-side.
    const result = await signup({
      name: fullName,
      email,
      password,
      city,
    });
    setIsSubmitting(false);

    if (result.ok) {
      router.push('/');
      return;
    }

    setStatusBanner({
      type: 'error',
      title: 'Could not create account',
      message: result.message,
    });
  };

  const handleGoogleAuth = async () => {
    setStatusBanner(null);
    setIsGoogleLoading(true);
    const result = await initiateGoogleOAuth('signup');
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

  return (
    <AuthLayout
      heading="Let's get started!"
      description={
        <>
          Create your account and start your journey
          <br className="hidden sm:inline" /> with Twiggy.
        </>
      }
      animationKey="signup"
    >
      <div className="text-center mb-3">
        <h2 className="text-[24px] md:text-[27px] font-extrabold text-[#37304F] tracking-tight leading-tight">
          Create your account
        </h2>
        <p className="mt-1 text-[13.5px] md:text-[14.5px] font-semibold text-[#6E677D]">
          Join Twiggy today! 💜
        </p>
      </div>

      {statusBanner && <StatusBanner status={statusBanner} />}

      <form onSubmit={handleSubmit} noValidate className="space-y-2.5">
        <AuthInput
          id="fullName"
          label="Full name"
          type="text"
          value={fullName}
          onChange={(event) => {
            setFullName(event.target.value);
            clearFieldError('fullName');
          }}
          placeholder="Enter your full name"
          icon={User}
          error={errors.fullName}
          autoComplete="name"
          compact
        />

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
          compact
        />

        <AuthSelect
          id="city"
          label="City"
          value={city}
          onChange={(event) => {
            setCity(event.target.value as City);
            clearFieldError('city');
          }}
          options={CITY_OPTIONS}
          placeholder="Select your city"
          icon={MapPin}
          error={errors.city}
          compact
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
          placeholder="Create a password"
          icon={Lock}
          error={errors.password}
          autoComplete="new-password"
          compact
          rightElement={
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="p-1 rounded-lg text-[#9D95AA] hover:text-[#8E61CC] hover:bg-[#F3ECFB] transition-colors cursor-pointer"
            >
              {showPassword ? (
                <EyeOff className="w-[16px] h-[16px]" />
              ) : (
                <Eye className="w-[16px] h-[16px]" />
              )}
            </button>
          }
        />

        <AuthInput
          id="confirmPassword"
          label="Confirm password"
          type={showConfirmPassword ? 'text' : 'password'}
          value={confirmPassword}
          onChange={(event) => {
            setConfirmPassword(event.target.value);
            clearFieldError('confirmPassword');
          }}
          placeholder="Confirm your password"
          icon={Lock}
          error={errors.confirmPassword}
          autoComplete="new-password"
          compact
          rightElement={
            <button
              type="button"
              onClick={() => setShowConfirmPassword((prev) => !prev)}
              aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
              className="p-1 rounded-lg text-[#9D95AA] hover:text-[#8E61CC] hover:bg-[#F3ECFB] transition-colors cursor-pointer"
            >
              {showConfirmPassword ? (
                <EyeOff className="w-[16px] h-[16px]" />
              ) : (
                <Eye className="w-[16px] h-[16px]" />
              )}
            </button>
          }
        />

        <div className="pt-0.5">
          <label className="flex items-start gap-2.5 cursor-pointer select-none group">
            <div className="relative flex items-center justify-center mt-0.5">
              <input
                id="acceptedTerms"
                type="checkbox"
                checked={acceptedTerms}
                onChange={(event) => {
                  setAcceptedTerms(event.target.checked);
                  clearFieldError('acceptedTerms');
                }}
                aria-invalid={Boolean(errors.acceptedTerms)}
                className="peer sr-only"
              />
              <div
                className={`w-[18px] h-[18px] rounded-[6px] border-[1.5px] flex items-center justify-center transition-all ${
                  acceptedTerms
                    ? 'bg-[#A77ADB] border-[#A77ADB] text-white'
                    : errors.acceptedTerms
                      ? 'border-[#E26D75] bg-[#FFF8F8]'
                      : 'border-[#D9CFE4] bg-white group-hover:border-[#A77ADB]'
                }`}
              >
                {acceptedTerms && <Check className="w-3 h-3" strokeWidth={3} />}
              </div>
            </div>
            <span className="text-[12px] font-semibold text-[#777181] leading-snug">
              I agree to Twiggy&apos;s{' '}
              <a
                href="#terms"
                onClick={(event) => event.preventDefault()}
                className="font-extrabold text-[#8F63CE] hover:underline"
              >
                Terms &amp; Conditions
              </a>{' '}
              and{' '}
              <a
                href="#privacy"
                onClick={(event) => event.preventDefault()}
                className="font-extrabold text-[#8F63CE] hover:underline"
              >
                Privacy Policy
              </a>
              .
            </span>
          </label>
          {errors.acceptedTerms && (
            <p
              role="alert"
              className="flex items-center gap-1.5 text-[12px] font-bold text-[#D64550] mt-1"
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{errors.acceptedTerms}</span>
            </p>
          )}
        </div>

        <div className="pt-1">
          <PrimaryAuthButton isLoading={isSubmitting} compact>
            {isSubmitting ? 'Creating account...' : 'Create account'}
          </PrimaryAuthButton>
        </div>
      </form>

      <div className="relative flex items-center my-3">
        <div className="flex-grow border-t border-[#EAE3F1]" />
        <span className="px-4 text-[12.5px] font-bold text-[#777181]">or</span>
        <div className="flex-grow border-t border-[#EAE3F1]" />
      </div>

      <GoogleAuthButton onClick={handleGoogleAuth} isLoading={isGoogleLoading} compact />

      <div className="mt-3 text-center text-[13.5px] font-semibold text-[#777181]">
        Already have an account?{' '}
        <Link
          href="/login"
          className="font-extrabold text-[#8F63CE] hover:text-[#764BB8] underline underline-offset-4 transition-colors"
        >
          Log in
        </Link>
      </div>
    </AuthLayout>
  );
}
