import { AlertCircle, CheckCircle2, Info } from 'lucide-react';

export interface StatusBannerState {
  type: 'success' | 'error' | 'info';
  title: string;
  message: string;
}

export function StatusBanner({ status }: { status: StatusBannerState }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`mb-3.5 rounded-[14px] px-3.5 py-2.5 text-[13px] border flex items-start gap-2.5 ${
        status.type === 'success'
          ? 'bg-[#F3FAF0] border-[#A8D28B] text-[#2F5B24]'
          : status.type === 'error'
            ? 'bg-[#FDF2F2] border-[#F2B8B5] text-[#9E2A2B]'
            : 'bg-[#F8F3FD] border-[#DFCEF4] text-[#4C3869]'
      }`}
    >
      {status.type === 'success' ? (
        <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-[#5D9B3D]" />
      ) : status.type === 'error' ? (
        <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-[#D64550]" />
      ) : (
        <Info className="w-4 h-4 mt-0.5 shrink-0 text-[#A77ADB]" />
      )}
      <div>
        <p className="font-extrabold leading-snug">{status.title}</p>
        <p className="mt-0.5 font-medium opacity-90 leading-snug">{status.message}</p>
      </div>
    </div>
  );
}
