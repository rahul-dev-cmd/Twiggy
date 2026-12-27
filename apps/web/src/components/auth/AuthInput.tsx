'use client';

import type { ChangeEvent, ReactNode } from 'react';
import { AlertCircle, type LucideIcon } from 'lucide-react';

export interface AuthInputProps {
  id: string;
  label: string;
  type?: 'text' | 'email' | 'password';
  value: string;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  placeholder: string;
  icon: LucideIcon;
  error?: string;
  autoComplete?: string;
  rightElement?: ReactNode;
  compact?: boolean;
}

export function AuthInput({
  id,
  label,
  type = 'text',
  value,
  onChange,
  placeholder,
  icon: Icon,
  error,
  autoComplete,
  rightElement,
  compact = false,
}: AuthInputProps) {
  const errorId = `${id}-error`;

  return (
    <div className={compact ? 'space-y-1' : 'space-y-1.5'}>
      <label htmlFor={id} className="block text-[13.5px] font-bold text-[#37304F] tracking-tight">
        {label}
      </label>

      <div
        className={`relative flex items-center rounded-[16px] border-[1.5px] transition-all duration-200 ${
          compact ? 'h-[44px]' : 'h-[54px]'
        } ${
          error
            ? 'border-[#E26D75] bg-[#FFFDFD] focus-within:border-[#D64550] focus-within:ring-4 focus-within:ring-[#E26D75]/15'
            : 'border-[#E8E1ED] bg-[#FCFAFE] hover:border-[#D5C6E5] focus-within:border-[#A77ADB] focus-within:bg-[#FFFFFF] focus-within:ring-4 focus-within:ring-[#A77ADB]/15'
        }`}
      >
        <div
          className={`ml-2.5 flex items-center justify-center shrink-0 rounded-[10px] transition-colors ${
            compact ? 'w-7.5 h-7.5' : 'w-9 h-9'
          } ${error ? 'bg-[#FDECEC] text-[#D64550]' : 'bg-[#ECE3F9] text-[#8E61CC]'}`}
        >
          <Icon className={compact ? 'w-[15px] h-[15px]' : 'w-[17px] h-[17px]'} strokeWidth={2.2} />
        </div>

        <input
          id={id}
          name={id}
          type={type}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          className="w-full h-full bg-transparent px-3 text-[14.5px] font-semibold text-[#37304F] placeholder:text-[#9D95AB] placeholder:font-medium focus:outline-none"
        />

        {rightElement && <div className="pr-2.5 flex items-center shrink-0">{rightElement}</div>}
      </div>

      {error && (
        <p
          id={errorId}
          role="alert"
          className="flex items-center gap-1.5 text-[12px] font-bold text-[#D64550] pt-0.5"
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
