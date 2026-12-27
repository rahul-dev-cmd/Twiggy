'use client';

import type { ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

export interface PrimaryAuthButtonProps {
  children: ReactNode;
  isLoading?: boolean;
  compact?: boolean;
  type?: 'submit' | 'button';
  onClick?: () => void;
}

export function PrimaryAuthButton({
  children,
  isLoading = false,
  compact = false,
  type = 'submit',
  onClick,
}: PrimaryAuthButtonProps) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={isLoading}
      className={`w-full ${
        compact ? 'h-[45px]' : 'h-[52px]'
      } rounded-2xl bg-gradient-to-r from-[#B58FE6] to-[#9A6DD4] text-white text-[15.5px] font-extrabold tracking-wide shadow-[0_10px_22px_-6px_rgba(167,122,219,0.55),inset_0_1px_1px_rgba(255,255,255,0.35)] hover:shadow-[0_14px_26px_-6px_rgba(167,122,219,0.65)] hover:-translate-y-[1px] active:translate-y-0 active:scale-[0.99] transition-all duration-200 disabled:opacity-70 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer`}
    >
      {isLoading && <Loader2 className="w-5 h-5 animate-spin" />}
      <span>{children}</span>
    </button>
  );
}
