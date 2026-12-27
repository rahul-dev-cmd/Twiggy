import type { Metadata } from 'next';
import { SignupForm } from '@/components/auth/SignupForm';

export const metadata: Metadata = {
  title: 'Sign up — Twiggy',
  description: 'Create your Twiggy account.',
};

export default function SignupPage() {
  return <SignupForm />;
}
