'use client';

import { useEffect } from 'react';
import { AlertTriangle, Bike, Clock, Loader2, ShieldAlert, ShoppingBag, X } from 'lucide-react';
import {
  isOrderActive,
  type ServerCart,
  type ServerOrder,
  type ServerOrderPreview,
  type ServerPendingPreview,
} from '@/lib/twiggy-api';

interface CartPanelProps {
  cart: ServerCart;
  preview: ServerOrderPreview | null;
  pendingPreview: ServerPendingPreview | null;
  activeOrder: ServerOrder | null;
  highlightOrder: boolean;
  busy: boolean;
  cancelling: boolean;
  cancelError: string | null;
  onRequestPreview: () => void;
  onFirstConfirm: () => void;
  onSecondConfirm: () => void;
  onCancelOrder: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

function getServerExtraConfirmReasons(pending: ServerPendingPreview): string[] {
  const reasons: string[] = [];
  if (pending.requiresHighValue) {
    reasons.push(`Order total (${formatInr(pending.totalAmount)}) is a high-value order.`);
  }
  if (pending.requiresOverBudget) {
    reasons.push(`Order total (${formatInr(pending.totalAmount)}) exceeds your default budget.`);
  }
  if (reasons.length === 0) {
    reasons.push('The server requires a second confirmation before placing this order.');
  }
  return reasons;
}

function CartContent({
  cart,
  preview,
  pendingPreview,
  activeOrder,
  highlightOrder,
  busy,
  cancelling,
  cancelError,
  onRequestPreview,
  onFirstConfirm,
  onSecondConfirm,
  onCancelOrder,
  onClose,
}: Omit<CartPanelProps, 'mobileOpen' | 'onCloseMobile'> & { onClose?: () => void }) {
  // Show cart whenever it has items — never hide an active cart behind an older order.
  const hasCartItems = cart.items.length > 0;
  const showOrder = !hasCartItems && activeOrder !== null;
  const awaitingSecondYes = pendingPreview?.awaitingSecondYes === true;
  const totalAmount = showOrder
    ? activeOrder.totalAmount
    : (pendingPreview?.totalAmount ?? preview?.totalAmount ?? cart.totalAmount);
  const etaMinutes = showOrder ? activeOrder.etaMinutes : (preview?.etaMinutes ?? cart.etaMinutes);
  const restaurantName = showOrder
    ? activeOrder.restaurant.name
    : (cart.restaurant?.name ?? preview?.restaurant.name ?? null);
  const serverFlagsExtra =
    pendingPreview?.requiresHighValue ||
    pendingPreview?.requiresOverBudget ||
    preview?.requiresHighValueConfirm ||
    preview?.requiresOverBudgetConfirm;

  return (
    <div className="flex h-full flex-col">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-xl font-extrabold text-[#37304F]">
            {showOrder ? 'Your Order' : 'Your Cart'}
          </h2>
          {restaurantName && (
            <p className="text-xs font-semibold text-[#777181]">{restaurantName}</p>
          )}
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cart panel"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#F5EFF9] text-[#37304F] transition hover:bg-[#EAE0F4] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Empty state */}
      {!hasCartItems && !showOrder && (
        <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-[#E4D9EE] bg-[#FDF9FF] px-5 py-10 text-center">
          <span className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F1E8FA] text-[#A77ADB]">
            <ShoppingBag className="h-6 w-6" />
          </span>
          <p className="text-sm font-extrabold text-[#37304F]">Your cart is empty</p>
          <p className="mt-1 text-xs font-medium leading-relaxed text-[#777181]">
            Tell Genie what you&apos;re craving. Items, totals, and delivery ETA will appear here
            directly from the server.
          </p>
        </div>
      )}

      {/* Cart items (text only, exact server DTO) */}
      {hasCartItems && (
        <ul className="mb-4 flex-1 space-y-2.5 overflow-y-auto pr-0.5">
          {cart.items.map((item) => (
            <li
              key={item.dishId}
              className="flex items-start justify-between gap-3 rounded-2xl border border-[#F0E8F5] bg-[#FFFCFF] px-3.5 py-3 shadow-[0_2px_10px_rgba(55,48,79,0.03)]"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-extrabold text-[#37304F]">{item.name}</p>
                <p className="mt-0.5 text-xs font-bold text-[#777181]">
                  {formatInr(item.lineTotal)}
                  {item.quantity > 1 && (
                    <span className="ml-1 font-medium text-[#9A93A6]">
                      ({formatInr(item.unitPrice)} each)
                    </span>
                  )}
                </p>
                {!item.safe && item.unsafeReasons.length > 0 && (
                  <p className="mt-1 text-xs font-bold text-[#B84C5C]">
                    {item.unsafeReasons[0]?.message}
                  </p>
                )}
              </div>
              <span className="shrink-0 rounded-full border border-[#EAE1F2] bg-[#FAF6FE] px-2.5 py-1 text-xs font-extrabold text-[#5E4785]">
                {item.quantity} ×
              </span>
            </li>
          ))}
        </ul>
      )}

      {/* Order items summary when showing active / just-placed order */}
      {showOrder && activeOrder.items.length > 0 && (
        <ul className="mb-4 flex-1 space-y-2 overflow-y-auto pr-0.5">
          {activeOrder.items.map((item) => (
            <li
              key={item.dishId}
              className="flex items-start justify-between gap-3 rounded-2xl border border-[#F0E8F5] bg-[#FFFCFF] px-3.5 py-2.5"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-extrabold text-[#37304F]">{item.dishName}</p>
                <p className="mt-0.5 text-xs font-bold text-[#777181]">
                  {formatInr(item.lineTotal)}
                </p>
              </div>
              <span className="shrink-0 rounded-full border border-[#EAE1F2] bg-[#FAF6FE] px-2.5 py-1 text-xs font-extrabold text-[#5E4785]">
                {item.quantity} ×
              </span>
            </li>
          ))}
        </ul>
      )}

      {(hasCartItems || showOrder) && (
        <div className="space-y-3 border-t border-[#F1E9F6] pt-4">
          <div className="flex items-center justify-between">
            <span className="text-base font-extrabold text-[#37304F]">Total</span>
            <span className="text-lg font-extrabold text-[#37304F]">{formatInr(totalAmount)}</span>
          </div>

          {etaMinutes !== null && (
            <div className="flex items-center gap-2 rounded-2xl border border-[#EDE5F3] bg-[#FCFAFE] px-3.5 py-2.5 text-xs font-bold text-[#524A69]">
              <Clock className="h-4 w-4 shrink-0 text-[#8F68C9]" />
              <span>ETA: {etaMinutes} min</span>
            </div>
          )}

          {/* Server cart safety warnings */}
          {hasCartItems && cart.warnings.length > 0 && (
            <div className="flex items-start gap-2 rounded-2xl border border-[#F2CAD2] bg-[#FFF5F7] px-3.5 py-2.5 text-xs font-semibold text-[#7A2E3A]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#C24D60]" />
              <ul className="space-y-0.5">
                {cart.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Step 1: Cart has items, no pending preview from server yet */}
          {hasCartItems && !pendingPreview && (
            <button
              type="button"
              onClick={onRequestPreview}
              disabled={busy || !cart.canOrder}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#B38AE4] to-[#986AD3] px-4 py-3 text-sm font-extrabold text-white shadow-[0_8px_18px_rgba(154,107,211,0.3)] transition hover:brightness-[1.03] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Preparing Preview…
                </>
              ) : (
                'Review Order'
              )}
            </button>
          )}

          {/* Step 2: Server preview active, awaiting first confirm */}
          {hasCartItems && pendingPreview && !awaitingSecondYes && (
            <div className="space-y-2.5">
              {serverFlagsExtra && (
                <div className="flex items-start gap-2 rounded-2xl border border-[#F3DCBA] bg-[#FFF9F0] px-3.5 py-2.5 text-xs font-semibold text-[#7A541C]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D48A24]" />
                  <span>
                    The server will ask for a second confirmation after you click Confirm Order.
                  </span>
                </div>
              )}
              <button
                type="button"
                onClick={onFirstConfirm}
                disabled={busy || !cart.canOrder}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#B38AE4] to-[#986AD3] px-4 py-3 text-sm font-extrabold text-white shadow-[0_8px_18px_rgba(154,107,211,0.3)] transition hover:brightness-[1.03] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
              >
                {busy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Confirming…
                  </>
                ) : (
                  'Confirm Order'
                )}
              </button>
            </div>
          )}

          {/* Step 3: Server reported awaitingSecondYes === true */}
          {hasCartItems && pendingPreview && awaitingSecondYes && (
            <div className="space-y-3 rounded-2xl border border-[#F2CAD2] bg-[#FFF5F7] p-3.5">
              <div className="flex items-start gap-2">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#C24D60]" />
                <div className="text-xs font-semibold text-[#7A2E3A]">
                  <p className="font-extrabold">Please confirm a second time</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">
                    {getServerExtraConfirmReasons(pendingPreview).map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                  <p className="mt-1.5 text-[11px] font-medium text-[#8C505A]">
                    To change items instead, message Genie in the chat.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onSecondConfirm}
                disabled={busy || !cart.canOrder}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#C24D60] px-4 py-2.5 text-sm font-extrabold text-white transition hover:bg-[#AE3F51] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
              >
                {busy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Placing Order…
                  </>
                ) : (
                  `Yes, Place Order (${formatInr(pendingPreview.totalAmount)})`
                )}
              </button>
            </div>
          )}

          {/* Active or just-placed order card */}
          {showOrder && (
            <div
              className={`space-y-2.5 rounded-2xl border p-4 transition-all duration-300 ${
                highlightOrder
                  ? 'border-[#A77ADB] bg-[#F1E6FC] ring-4 ring-[#A77ADB]/30 shadow-[0_8px_22px_rgba(167,122,219,0.28)]'
                  : 'border-[#E6D9F5] bg-[#F5EEFC]'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white text-[#8F62CC] shadow-sm">
                  <Bike className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-[#37304F]">
                    {activeOrder.status === 'CANCELLED'
                      ? 'Order Cancelled'
                      : activeOrder.status === 'DELIVERED'
                        ? 'Order Delivered! 🎉'
                        : 'Order Placed! 🎉'}
                  </p>
                  <p className="text-xs font-bold text-[#6C5791]">
                    Status: {activeOrder.status.replace(/_/g, ' ')}
                    {isOrderActive(activeOrder.status) ? ' · live' : ''}
                  </p>
                  <p className="truncate text-[11px] font-medium text-[#8B7DA3]">
                    Order #{activeOrder.id}
                  </p>
                  {activeOrder.cancelledReason && (
                    <p className="mt-0.5 text-[11px] font-medium text-[#8F3342]">
                      {activeOrder.cancelledReason}
                    </p>
                  )}
                </div>
              </div>

              {cancelError && (
                <p className="rounded-xl border border-[#F5D2D8] bg-[#FFF5F6] px-3 py-2 text-xs font-bold text-[#8F3342]">
                  {cancelError}
                </p>
              )}

              {activeOrder.canCancel && activeOrder.status !== 'CANCELLED' && (
                <button
                  type="button"
                  onClick={onCancelOrder}
                  disabled={cancelling}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#EBC7CE] bg-white px-4 py-2 text-xs font-extrabold text-[#B84C5C] transition hover:bg-[#FFF5F6] disabled:opacity-60 cursor-pointer"
                >
                  {cancelling ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Cancelling…
                    </>
                  ) : (
                    'Cancel Order'
                  )}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function CartPanel(props: CartPanelProps) {
  const { mobileOpen, onCloseMobile } = props;

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseMobile();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  return (
    <>
      <aside className="hidden w-[350px] shrink-0 lg:block xl:w-[376px]">
        <div className="sticky top-20 flex max-h-[calc(100vh-6.5rem)] flex-col rounded-[28px] border border-[#F2EBF5] bg-white p-6 shadow-[0_18px_46px_rgba(55,48,79,0.06)]">
          <CartContent {...props} />
        </div>
      </aside>

      <div
        className={`fixed inset-0 z-50 lg:hidden ${
          mobileOpen ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
        aria-hidden={!mobileOpen}
      >
        <div
          onClick={onCloseMobile}
          className={`absolute inset-0 bg-[#251D38]/40 backdrop-blur-[2px] transition-opacity duration-200 ${
            mobileOpen ? 'opacity-100' : 'opacity-0'
          }`}
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Your Cart"
          className={`absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-[28px] bg-white px-5 pb-7 pt-3 shadow-[0_-16px_44px_rgba(55,48,79,0.18)] transition-transform duration-300 ease-out ${
            mobileOpen ? 'translate-y-0' : 'translate-y-full'
          }`}
        >
          <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-[#E6DCEB]" />
          <CartContent {...props} onClose={onCloseMobile} />
        </div>
      </div>
    </>
  );
}
