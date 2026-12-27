import type { Metadata } from 'next';
import { ProfileView } from '@/components/profile/ProfileView';

export const metadata: Metadata = {
  title: 'Your Profile — Twiggy',
  description: 'Manage your delivery address, city, diet, allergens, and default budget.',
};

export default function ProfilePage() {
  return <ProfileView />;
}
