import type { Metadata } from 'next';
import { LoginForm } from '@/components/auth/LoginForm';

export const metadata: Metadata = {
  title: 'Log in — Twiggy',
  description: 'Log in to your Twiggy account.',
};

export default function LoginPage() {
  return <LoginForm />;
}
