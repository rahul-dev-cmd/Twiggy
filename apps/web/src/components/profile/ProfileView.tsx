'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  RefreshCw,
} from 'lucide-react';
import {
  ALLERGENS,
  ALLERGEN_LABELS,
  ApiError,
  CITIES,
  DIETS,
  DIET_LABELS,
  fetchMe,
  patchMe,
  type Allergen,
  type City,
  type Diet,
  type PublicUser,
} from '@/lib/twiggy-api';
import { ProfileBoyIllustration } from '../illustrations/TwiggyArt';
import { TwiggyNav } from '../shared/TwiggyNav';

export function ProfileView() {
  const router = useRouter();

  const [profile, setProfile] = useState<PublicUser | null>(null);
  const [address, setAddress] = useState('');
  const [city, setCity] = useState<City>('Bengaluru');
  const [diet, setDiet] = useState<Diet>('veg');
  const [allergens, setAllergens] = useState<Allergen[]>([]);
  const [defaultBudget, setDefaultBudget] = useState('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [coldStart, setColdStart] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchMe({ onColdStart: setColdStart });
      setProfile(data);
      setAddress(data.address);
      setCity(data.city);
      setDiet(data.diet);
      setAllergens(data.allergens);
      setDefaultBudget(data.defaultBudget !== null ? String(data.defaultBudget) : '');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace('/login');
        return;
      }
      setLoadError(
        err instanceof Error ? err.message : 'Could not load your profile. Please try again.',
      );
    } finally {
      setLoading(false);
      setColdStart(false);
    }
  }, [router]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const toggleAllergen = (value: Allergen) => {
    setAllergens((prev) =>
      prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value],
    );
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStatusBanner(null);

    let parsedBudget: number | null = null;
    if (defaultBudget.trim() !== '') {
      const numeric = Number(defaultBudget);
      if (!Number.isFinite(numeric) || numeric <= 0) {
        setStatusBanner({
          type: 'error',
          message: 'Default budget must be a positive amount in ₹.',
        });
        return;
      }
      parsedBudget = Math.round(numeric);
    }

    setSaving(true);
    try {
      const updated = await patchMe(
        {
          address: address.trim(),
          city,
          diet,
          allergens,
          defaultBudget: parsedBudget,
        },
        { onColdStart: setColdStart },
      );
      setProfile(updated);
      setAddress(updated.address);
      setCity(updated.city);
      setDiet(updated.diet);
      setAllergens(updated.allergens);
      setDefaultBudget(updated.defaultBudget !== null ? String(updated.defaultBudget) : '');
      setStatusBanner({
        type: 'success',
        message: 'Your profile and food preferences have been saved.',
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace('/login');
        return;
      }
      const detail =
        err instanceof ApiError && err.issues?.length
          ? `${err.message} (${err.issues.map((i) => i.message).join(', ')})`
          : err instanceof Error
            ? err.message
            : 'Unable to save profile right now.';
      setStatusBanner({ type: 'error', message: detail });
    } finally {
      setSaving(false);
      setColdStart(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FFF8F4] text-[#37304F]">
      <TwiggyNav activeRoute="profile" userId={profile?.id} userName={profile?.name} />

      <main className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-[1440px] flex-col lg:flex-row lg:items-stretch">
        <section className="relative overflow-hidden bg-[#FDF2E9] lg:w-[54%]">
          <div className="lg:hidden">
            <ProfileBoyIllustration compact />
          </div>
          <div className="hidden h-full min-h-[620px] lg:block">
            <ProfileBoyIllustration />
          </div>
        </section>

        <section className="flex flex-1 items-center justify-center px-4 py-6 sm:px-6 lg:w-[46%] lg:p-8">
          <div className="w-full max-w-[520px] rounded-[28px] border border-[#F2EBF5] bg-white p-6 shadow-[0_18px_50px_rgba(55,48,79,0.07)] sm:p-8">
            <div className="mb-6">
              <h1 className="text-[28px] font-extrabold leading-tight tracking-tight text-[#37304F]">
                Your Profile
              </h1>
              <p className="mt-1 text-sm font-medium text-[#777181]">
                Tell us a bit about yourself so Genie respects your city, diet, allergens, and
                budget.
              </p>
            </div>

            {coldStart && (
              <div
                role="status"
                className="mb-5 flex items-start gap-2.5 rounded-2xl border border-[#E7DAF7] bg-[#FAF6FE] px-4 py-3 text-sm font-semibold text-[#5E4785]"
              >
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#A77ADB]" />
                <span>
                  Waking up the Twiggy server… cold starts on Render can take up to 30–60 seconds.
                </span>
              </div>
            )}

            {loading ? (
              <div className="space-y-4 py-4" aria-busy="true">
                <div className="h-12 animate-pulse rounded-2xl bg-[#F6F0FA]" />
                <div className="h-12 animate-pulse rounded-2xl bg-[#F6F0FA]" />
                <div className="h-10 animate-pulse rounded-2xl bg-[#F6F0FA]" />
                <div className="h-16 animate-pulse rounded-2xl bg-[#F6F0FA]" />
                <div className="h-12 animate-pulse rounded-2xl bg-[#F6F0FA]" />
              </div>
            ) : loadError ? (
              <div className="rounded-2xl border border-[#F5D2D8] bg-[#FFF5F6] p-5 text-center">
                <AlertCircle className="mx-auto mb-2 h-6 w-6 text-[#C24D60]" />
                <p className="text-sm font-bold text-[#7A2E3A]">{loadError}</p>
                <button
                  type="button"
                  onClick={() => void loadProfile()}
                  className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#A77ADB] px-5 py-2 text-sm font-bold text-white transition hover:bg-[#9464CF] cursor-pointer"
                >
                  <RefreshCw className="h-4 w-4" />
                  Retry
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-5" noValidate>
                <div>
                  <label
                    htmlFor="profile-address"
                    className="mb-1.5 block text-sm font-bold text-[#37304F]"
                  >
                    Address
                  </label>
                  <div className="flex items-center gap-3 rounded-2xl border border-[#E8E1ED] bg-[#FFFDFF] px-3 py-2.5 transition focus-within:border-[#A77ADB] focus-within:ring-2 focus-within:ring-[#A77ADB]/20">
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F3ECFB] text-[#9A6FD3]">
                      <MapPin className="h-4 w-4" />
                    </span>
                    <input
                      id="profile-address"
                      type="text"
                      value={address}
                      maxLength={300}
                      onChange={(event) => setAddress(event.target.value)}
                      placeholder="Enter your delivery address"
                      className="w-full bg-transparent text-sm font-semibold text-[#37304F] placeholder:font-medium placeholder:text-[#A49DB0] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="profile-city"
                    className="mb-1.5 block text-sm font-bold text-[#37304F]"
                  >
                    City
                  </label>
                  <div className="flex items-center gap-3 rounded-2xl border border-[#E8E1ED] bg-[#FFFDFF] px-3 py-2.5 transition focus-within:border-[#A77ADB] focus-within:ring-2 focus-within:ring-[#A77ADB]/20">
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F3ECFB] text-[#9A6FD3]">
                      <Building2 className="h-4 w-4" />
                    </span>
                    <select
                      id="profile-city"
                      value={city}
                      onChange={(event) => setCity(event.target.value as City)}
                      className="w-full bg-transparent text-sm font-semibold text-[#37304F] focus:outline-none cursor-pointer"
                    >
                      {CITIES.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <span className="mb-2 block text-sm font-bold text-[#37304F]">
                    Diet Preference
                  </span>
                  <div
                    className="flex flex-wrap gap-2"
                    role="radiogroup"
                    aria-label="Diet Preference"
                  >
                    {DIETS.map((option) => {
                      const active = diet === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setDiet(option)}
                          className={`rounded-full px-4 py-2 text-sm font-bold transition cursor-pointer ${
                            active
                              ? 'bg-[#A77ADB] text-white shadow-[0_6px_14px_rgba(167,122,219,0.34)]'
                              : 'border border-[#E8E1ED] bg-white text-[#524A69] hover:border-[#C4A5E8] hover:bg-[#FAF6FE]'
                          }`}
                        >
                          {DIET_LABELS[option]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="mb-2 flex items-baseline justify-between gap-2">
                    <span className="text-sm font-bold text-[#37304F]">
                      Allergens <span className="font-medium text-[#777181]">(optional)</span>
                    </span>
                    <span className="text-xs font-semibold text-[#777181]">
                      {allergens.length === 0 ? 'None selected' : `${allergens.length} selected`}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Allergens">
                    {ALLERGENS.map((option) => {
                      const selected = allergens.includes(option);
                      return (
                        <button
                          key={option}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => toggleAllergen(option)}
                          className={`rounded-full px-3.5 py-1.5 text-sm font-bold transition cursor-pointer ${
                            selected
                              ? 'border border-[#A77ADB] bg-[#F1E7FB] text-[#5B3593]'
                              : 'border border-[#E8E1ED] bg-white text-[#524A69] hover:border-[#C4A5E8] hover:bg-[#FAF6FE]'
                          }`}
                        >
                          {ALLERGEN_LABELS[option]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="profile-budget"
                    className="mb-1.5 block text-sm font-bold text-[#37304F]"
                  >
                    Default Budget
                  </label>
                  <div className="flex items-center gap-3 rounded-2xl border border-[#E8E1ED] bg-[#FFFDFF] px-3 py-2.5 transition focus-within:border-[#A77ADB] focus-within:ring-2 focus-within:ring-[#A77ADB]/20">
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F3ECFB] text-sm font-extrabold text-[#9A6FD3]">
                      ₹
                    </span>
                    <input
                      id="profile-budget"
                      type="number"
                      min={1}
                      step={1}
                      inputMode="numeric"
                      value={defaultBudget}
                      onChange={(event) => setDefaultBudget(event.target.value)}
                      placeholder="e.g. 500"
                      className="w-full bg-transparent text-sm font-semibold text-[#37304F] placeholder:font-medium placeholder:text-[#A49DB0] focus:outline-none"
                    />
                  </div>
                </div>

                {statusBanner && (
                  <div
                    role="status"
                    className={`flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-sm font-semibold ${
                      statusBanner.type === 'success'
                        ? 'border-[#CBE5B9] bg-[#F5FBF1] text-[#356324]'
                        : 'border-[#F5D2D8] bg-[#FFF5F6] text-[#8F3342]'
                    }`}
                  >
                    {statusBanner.type === 'success' ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#66A445]" />
                    ) : (
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#C24D60]" />
                    )}
                    <span>{statusBanner.message}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={saving}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#B38AE4] to-[#986AD3] px-5 py-3.5 text-base font-extrabold text-white shadow-[0_10px_22px_rgba(154,107,211,0.34)] transition hover:brightness-[1.03] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-65 cursor-pointer"
                >
                  {saving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Saving Profile…
                    </>
                  ) : (
                    'Save Profile'
                  )}
                </button>
              </form>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
