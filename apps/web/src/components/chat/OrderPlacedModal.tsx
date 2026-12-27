'use client';

import { useEffect } from 'react';
import { Bike, Clock, X } from 'lucide-react';
import type { ServerOrder } from '@/lib/twiggy-api';

interface OrderPlacedModalProps {
  order: ServerOrder;
  onTrackOrder: () => void;
  onClose: () => void;
}

export function OrderPlacedModal({ order, onTrackOrder, onClose }: OrderPlacedModalProps) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-placed-title"
    >
      <div
        onClick={onClose}
        aria-hidden="true"
        className="absolute inset-0 bg-[#251D38]/40 backdrop-blur-[2px]"
      />
      <div className="twiggy-fade relative z-10 w-full max-w-sm rounded-[28px] border border-[#EFE5F8] bg-white p-6 text-center shadow-[0_24px_60px_rgba(55,48,79,0.2)]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close order confirmation"
          className="absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#F5EFF9] text-[#524A69] transition hover:bg-[#EAE0F4] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="mx-auto mb-3 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F1E8FA] text-[#8F62CC] shadow-sm">
          <Bike className="h-7 w-7" />
        </div>

        <h2
          id="order-placed-title"
          className="text-[22px] font-extrabold tracking-tight text-[#37304F]"
        >
          Hurray! Order placed 🎉
        </h2>
        <p className="mt-1 text-sm font-semibold text-[#6E677D]">{order.restaurant.name}</p>

        <div className="mt-4 space-y-2 rounded-2xl border border-[#EFE6F5] bg-[#FAF6FE] p-4 text-sm">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#6E677D]">Total</span>
            <span className="text-base font-extrabold text-[#37304F]">
              ₹{order.totalAmount.toLocaleString('en-IN')}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#6E677D]">
              <Clock className="h-4 w-4 text-[#8F68C9]" />
              ETA
            </span>
            <span className="font-extrabold text-[#37304F]">{order.etaMinutes} min</span>
          </div>
          <p className="truncate pt-1 text-[11px] font-medium text-[#8B7DA3]">Order #{order.id}</p>
        </div>

        <button
          type="button"
          onClick={onTrackOrder}
          className="mt-5 flex w-full items-center justify-center rounded-2xl bg-gradient-to-r from-[#B38AE4] to-[#986AD3] px-4 py-3 text-sm font-extrabold text-white shadow-[0_8px_18px_rgba(154,107,211,0.32)] transition hover:brightness-[1.03] active:scale-[0.99] cursor-pointer"
        >
          Track order
        </button>
      </div>
    </div>
  );
}
