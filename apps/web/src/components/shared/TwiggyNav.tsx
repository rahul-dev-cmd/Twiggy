'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, LogOut, MessageCircle, ShoppingBag, User } from 'lucide-react';
import { logoutSession } from '@/lib/twiggy-api';
import { TwiggyChefLogo, UserAvatarBadge } from '../illustrations/TwiggyArt';

interface TwiggyNavProps {
  activeRoute: 'profile' | 'chat';
  userId?: string;
  userName?: string;
  mobileCartCount?: number;
  mobileCartLabel?: string;
  onOpenMobileCart?: () => void;
}

export function TwiggyNav({
  activeRoute,
  userId,
  userName,
  mobileCartCount = 0,
  mobileCartLabel,
  onOpenMobileCart,
}: TwiggyNavProps) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const handleLogout = async () => {
    setLoggingOut(true);
    await logoutSession(userId);
    router.replace('/login');
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[#EFE6F2] bg-[#FFF8F4]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link
          href="/chat"
          className="inline-flex items-center gap-2.5 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#A77ADB]"
        >
          <TwiggyChefLogo size={34} />
          <span className="text-[22px] font-extrabold tracking-tight text-[#37304F]">Twiggy</span>
        </Link>

        <div className="flex items-center gap-2 sm:gap-4">
          {activeRoute === 'chat' && onOpenMobileCart && (
            <button
              type="button"
              onClick={onOpenMobileCart}
              aria-label="Open your cart"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E8E1ED] bg-white px-3 py-1.5 text-sm font-bold text-[#37304F] shadow-[0_2px_8px_rgba(55,48,79,0.06)] transition hover:border-[#C4A5E8] lg:hidden"
            >
              <ShoppingBag className="h-4 w-4 text-[#A77ADB]" />
              <span>{mobileCartLabel || 'Cart'}</span>
              {mobileCartCount > 0 && (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#A77ADB] px-1.5 text-xs font-extrabold text-white">
                  {mobileCartCount}
                </span>
              )}
            </button>
          )}

          {activeRoute === 'chat' ? (
            <div className="flex items-center gap-3 sm:gap-4">
              <Link
                href="/profile"
                className="inline-flex items-center gap-2 rounded-full px-2 py-1 text-sm font-bold text-[#37304F] transition hover:bg-[#F3EAF9]"
              >
                <UserAvatarBadge name={userName} />
                <span className="hidden sm:inline">Profile</span>
              </Link>
              <span className="hidden h-4 w-px bg-[#DFD5E8] sm:inline-block" />
              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-sm font-bold text-[#777181] transition hover:bg-[#F3EAF9] hover:text-[#37304F] disabled:opacity-60 cursor-pointer"
              >
                <LogOut className="h-4 w-4 sm:hidden" />
                <span>{loggingOut ? 'Logging out…' : 'Log out'}</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <Link
                href="/chat"
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E8E1ED] bg-white px-3.5 py-1.5 text-sm font-bold text-[#37304F] transition hover:border-[#C4A5E8] hover:bg-[#FAF6FD]"
              >
                <MessageCircle className="h-4 w-4 text-[#A77ADB]" />
                <span>Chat with Genie</span>
              </Link>

              <div className="relative" ref={dropdownRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  className="inline-flex items-center gap-1.5 rounded-full p-1 pr-2 transition hover:bg-[#F3EAF9] cursor-pointer"
                >
                  <UserAvatarBadge name={userName} />
                  <ChevronDown
                    className={`h-4 w-4 text-[#777181] transition-transform ${
                      menuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-48 rounded-2xl border border-[#EFE6F2] bg-white p-1.5 shadow-[0_14px_34px_rgba(55,48,79,0.12)]"
                  >
                    <Link
                      href="/chat"
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-bold text-[#37304F] transition hover:bg-[#FAF6FD]"
                    >
                      <MessageCircle className="h-4 w-4 text-[#A77ADB]" />
                      Order with Genie
                    </Link>
                    <Link
                      href="/profile"
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-bold text-[#37304F] transition hover:bg-[#FAF6FD]"
                    >
                      <User className="h-4 w-4 text-[#A77ADB]" />
                      Your Profile
                    </Link>
                    <div className="my-1 h-px bg-[#F1EAF5]" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleLogout}
                      disabled={loggingOut}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-bold text-[#B84C5C] transition hover:bg-[#FDF2F4] disabled:opacity-60 cursor-pointer"
                    >
                      <LogOut className="h-4 w-4" />
                      {loggingOut ? 'Logging out…' : 'Log out'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
