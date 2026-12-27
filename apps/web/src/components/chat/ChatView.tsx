'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Check,
  Clock,
  Loader2,
  Send,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { stripMarkdown } from '@/lib/plain-text';
import {
  ApiError,
  EMPTY_CART,
  cancelOrder,
  clearStoredConversationId,
  fetchMe,
  formatToolLabel,
  getCart,
  getLatestOrder,
  getOrderById,
  getStoredConversationId,
  isOrderActive,
  setStoredConversationId,
  streamChatMessage,
  type ChatMessage,
  type ConfirmAction,
  type PublicUser,
  type ServerCart,
  type ServerOrder,
  type ServerOrderPreview,
  type ServerPendingPreview,
  type ToolStep,
} from '@/lib/twiggy-api';
import { GenieMascot } from '../illustrations/TwiggyArt';
import { TwiggyNav } from '../shared/TwiggyNav';
import { CartPanel } from './CartPanel';
import { OrderPlacedModal } from './OrderPlacedModal';

const ORDER_POLL_INTERVAL_MS = 5000;

function ToolStepPill({ step }: { step: ToolStep }) {
  return (
    <div className="inline-flex max-w-full items-center gap-2 rounded-2xl border border-[#EFE7F5] bg-white px-3.5 py-2 text-xs font-bold text-[#4A4163] shadow-[0_3px_10px_rgba(55,48,79,0.04)]">
      {step.status === 'running' && (
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-lg bg-[#F1E8FA] text-[#9A6FD3]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        </span>
      )}
      {step.status === 'done' && (
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-lg bg-[#A8D28B] text-white">
          <Check className="h-3.5 w-3.5 stroke-[3]" />
        </span>
      )}
      {step.status === 'blocked' && (
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-lg bg-[#FBE5C4] text-[#9E5B13]">
          <ShieldAlert className="h-3.5 w-3.5" />
        </span>
      )}
      {step.status === 'error' && (
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-lg bg-[#F7D8D5] text-[#B84C5C]">
          <AlertCircle className="h-3.5 w-3.5" />
        </span>
      )}
      <Wrench className="hidden h-3 w-3 shrink-0 text-[#B4A9C6] sm:inline" />
      <span className="truncate">{step.label}</span>
    </div>
  );
}

export function ChatView() {
  const router = useRouter();

  const [profile, setProfile] = useState<PublicUser | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);

  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [coldStart, setColdStart] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);

  const [cart, setCart] = useState<ServerCart>(EMPTY_CART);
  const [preview, setPreview] = useState<ServerOrderPreview | null>(null);
  const [pendingPreview, setPendingPreview] = useState<ServerPendingPreview | null>(null);
  const [activeOrder, setActiveOrder] = useState<ServerOrder | null>(null);
  const [placedModalOrder, setPlacedModalOrder] = useState<ServerOrder | null>(null);
  const [highlightOrder, setHighlightOrder] = useState(false);
  const [cancellingOrder, setCancellingOrder] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const endOfMessagesRef = useRef<HTMLDivElement>(null);

  const loadSession = useCallback(async () => {
    setInitializing(true);
    setInitError(null);
    try {
      const me = await fetchMe({ onColdStart: setColdStart });
      const [restoredCart, latestOrder] = await Promise.all([
        getCart({ onColdStart: setColdStart }),
        getLatestOrder({ onColdStart: setColdStart }),
      ]);
      setProfile(me);
      setConversationId(getStoredConversationId(me.id));
      setCart(restoredCart);
      // Only restore an order on reload if it is currently active (never a stale old order).
      if (latestOrder && isOrderActive(latestOrder.status)) {
        setActiveOrder(latestOrder);
      } else {
        setActiveOrder(null);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace('/login');
        return;
      }
      setInitError(err instanceof Error ? err.message : 'Could not connect to Twiggy right now.');
    } finally {
      setInitializing(false);
      setColdStart(false);
    }
  }, [router]);

  useEffect(() => {
    void loadSession();
    return () => {
      abortRef.current?.abort();
      if (highlightTimerRef.current) {
        clearTimeout(highlightTimerRef.current);
      }
    };
  }, [loadSession]);

  // Poll GET /api/orders/:id while an order is active so timestamp-driven transitions stay live.
  useEffect(() => {
    const orderId = activeOrder?.id;
    const status = activeOrder?.status;
    if (!orderId || !status || !isOrderActive(status)) {
      return;
    }

    let cancelled = false;
    const interval = setInterval(async () => {
      try {
        const refreshed = await getOrderById(orderId);
        if (!cancelled) {
          setActiveOrder(refreshed);
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401 && !cancelled) {
          router.replace('/login');
        }
      }
    }, ORDER_POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [activeOrder?.id, activeOrder?.status, router]);

  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  const sendMessageToServer = useCallback(
    async (text: string, confirmAction?: ConfirmAction) => {
      const trimmed = text.trim();
      if (!trimmed || streaming) return;

      setStreamError(null);
      setCancelError(null);
      setStreaming(true);

      const userMsgId = `user-${Date.now()}`;
      const assistantMsgId = `assistant-${Date.now() + 1}`;
      const toolCounter = { value: 0 };

      setMessages((prev) => [
        ...prev,
        { id: userMsgId, role: 'user', content: trimmed },
        { id: assistantMsgId, role: 'assistant', content: '', toolSteps: [] },
      ]);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        await streamChatMessage(
          { message: trimmed, conversationId, confirmAction },
          {
            onColdStart: (flag) => setColdStart(flag),
            onTextDelta: (delta) => {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId ? { ...m, content: m.content + delta } : m,
                ),
              );
            },
            onToolCall: ({ toolName }) => {
              toolCounter.value += 1;
              const step: ToolStep = {
                id: `${toolName}-${toolCounter.value}`,
                toolName,
                label: formatToolLabel(toolName),
                status: 'running',
              };
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId ? { ...m, toolSteps: [...(m.toolSteps ?? []), step] } : m,
                ),
              );
            },
            onToolResult: ({ toolName, isError, blockedByGate, detail }) => {
              const status: ToolStep['status'] = blockedByGate
                ? 'blocked'
                : isError
                  ? 'error'
                  : 'done';
              const label = formatToolLabel(toolName).replace(/…$/, '');
              setMessages((prev) =>
                prev.map((m) => {
                  if (m.id !== assistantMsgId) return m;
                  const steps = m.toolSteps ?? [];
                  // Match the most recent running step with the same toolName.
                  const matchIdx = steps.findIndex(
                    (s) => s.toolName === toolName && s.status === 'running',
                  );
                  if (matchIdx >= 0) {
                    const next = [...steps];
                    next[matchIdx] = {
                      ...next[matchIdx]!,
                      label,
                      status,
                      detail,
                    };
                    return { ...m, toolSteps: next };
                  }
                  return {
                    ...m,
                    toolSteps: [
                      ...steps,
                      { id: `${toolName}-${steps.length + 1}`, toolName, label, status, detail },
                    ],
                  };
                }),
              );
            },
            onCartUpdated: (updatedCart) => {
              setCart(updatedCart);
              if (
                updatedCart.items.length > 0 &&
                activeOrder &&
                !isOrderActive(activeOrder.status)
              ) {
                setActiveOrder(null);
              }
            },
            onPreviewReady: (nextPreview) => {
              setPreview(nextPreview);
            },
            onOrderPlaced: (placedOrder) => {
              setActiveOrder(placedOrder);
              // Popup opens strictly on the live order-placed SSE event (never on reload).
              setPlacedModalOrder(placedOrder);
              setCart(EMPTY_CART);
              setPreview(null);
              setPendingPreview(null);
            },
            onError: ({ message }) => {
              setStreamError(message);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, content: m.content || message, error: true }
                    : m,
                ),
              );
            },
            onDone: ({ conversationId: nextConvId, pendingPreview: nextPending }) => {
              setConversationId(nextConvId);
              if (profile?.id) {
                setStoredConversationId(profile.id, nextConvId);
              }
              setPendingPreview(nextPending);
              if (!nextPending) {
                setPreview(null);
              }
            },
          },
          controller.signal,
        );
      } catch (err) {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace('/login');
          return;
        }
        if (err instanceof ApiError && err.code === 'CONVERSATION_NOT_FOUND') {
          setConversationId(null);
          clearStoredConversationId(profile?.id);
        }
        const message =
          err instanceof Error ? err.message : 'Connection interrupted while waiting for Genie.';
        setStreamError(message);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId ? { ...m, content: m.content || message, error: true } : m,
          ),
        );
      } finally {
        setStreaming(false);
        setColdStart(false);
        abortRef.current = null;
      }
    },
    [activeOrder, conversationId, profile?.id, router, streaming],
  );

  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = inputValue.trim();
    if (!text || streaming) return;
    setInputValue('');
    void sendMessageToServer(text);
  };

  const handleRequestPreview = () => {
    setMobileCartOpen(false);
    void sendMessageToServer('Show my order preview so I can confirm.');
  };

  // First confirm always delegates the high-value/over-budget decision to the server.
  const handleFirstConfirm = () => {
    void sendMessageToServer('yes', 'confirm_preview');
  };

  // Second confirm is only reachable after the server returns pendingPreview.awaitingSecondYes === true.
  const handleSecondConfirm = () => {
    setMobileCartOpen(false);
    void sendMessageToServer('yes', 'confirm_high_value');
  };

  const handleCancelOrder = async () => {
    if (!activeOrder || !activeOrder.canCancel || cancellingOrder) return;
    setCancellingOrder(true);
    setCancelError(null);
    try {
      const updated = await cancelOrder(activeOrder.id);
      setActiveOrder(updated);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace('/login');
        return;
      }
      setCancelError(err instanceof Error ? err.message : 'Could not cancel this order.');
    } finally {
      setCancellingOrder(false);
    }
  };

  const handleTrackOrder = useCallback(() => {
    setPlacedModalOrder(null);
    setHighlightOrder(true);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileCartOpen(true);
    }
    if (highlightTimerRef.current) {
      clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = setTimeout(() => {
      setHighlightOrder(false);
      highlightTimerRef.current = null;
    }, 3500);
  }, []);

  const totalItemCount = cart.items.reduce((sum, item) => sum + item.quantity, 0);
  const showingOrderOnMobile = totalItemCount === 0 && activeOrder !== null;
  const mobileCartLabel = showingOrderOnMobile
    ? 'Order'
    : cart.totalAmount > 0
      ? `₹${cart.totalAmount.toLocaleString('en-IN')}`
      : 'Cart';

  return (
    <div className="flex min-h-screen flex-col bg-[#FFF8F4] text-[#37304F]">
      <TwiggyNav
        activeRoute="chat"
        userId={profile?.id}
        userName={profile?.name}
        mobileCartCount={totalItemCount}
        mobileCartLabel={mobileCartLabel}
        onOpenMobileCart={() => setMobileCartOpen(true)}
      />

      <main className="mx-auto flex w-full max-w-[1440px] flex-1 gap-6 px-4 py-4 sm:px-6 lg:px-8 lg:py-6">
        <section className="flex min-w-0 flex-1 flex-col">
          {coldStart && (
            <div
              role="status"
              className="mb-3 flex items-start gap-2.5 rounded-2xl border border-[#E7DAF7] bg-[#FAF6FE] px-4 py-3 text-sm font-semibold text-[#5E4785]"
            >
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#A77ADB]" />
              <span>
                Waking up the Twiggy server… Render cold starts can take up to 30–60 seconds on the
                first request.
              </span>
            </div>
          )}

          {initError && (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-[#F5D2D8] bg-[#FFF5F6] px-4 py-3 text-sm font-bold text-[#8F3342]">
              <span className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {initError}
              </span>
              <button
                type="button"
                onClick={() => void loadSession()}
                className="shrink-0 rounded-full bg-[#C24D60] px-3.5 py-1 text-xs font-extrabold text-white cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          <div className="flex-1 space-y-5 overflow-y-auto pb-6">
            <div className="flex items-start gap-3 sm:gap-4">
              <GenieMascot size={74} showSparkles />
              <div className="max-w-xl rounded-[24px] rounded-tl-md bg-[#EFE7FA] px-5 py-4 shadow-[0_6px_18px_rgba(167,122,219,0.12)]">
                <p className="text-base font-extrabold text-[#37304F] sm:text-lg">
                  Hi{profile?.name ? `, ${profile.name.split(' ')[0]}` : ''}! I&apos;m Genie 👋
                </p>
                <p className="mt-0.5 text-sm font-semibold text-[#574D70]">
                  What would you like to order today?
                </p>
                {!initializing && profile && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px] font-bold text-[#6A5394]">
                    <span className="rounded-full bg-white/80 px-2.5 py-0.5">
                      City: {profile.city}
                    </span>
                    <span className="rounded-full bg-white/80 px-2.5 py-0.5">
                      Diet: {profile.diet}
                    </span>
                    {profile.allergens.length > 0 && (
                      <span className="rounded-full bg-white/80 px-2.5 py-0.5">
                        Allergens: {profile.allergens.join(', ')}
                      </span>
                    )}
                    {profile.defaultBudget !== null && (
                      <span className="rounded-full bg-white/80 px-2.5 py-0.5">
                        Budget: ₹{profile.defaultBudget.toLocaleString('en-IN')}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {initializing && (
              <div className="flex items-center gap-2 pl-2 text-sm font-bold text-[#777181]">
                <Loader2 className="h-4 w-4 animate-spin text-[#A77ADB]" />
                Loading your Twiggy session…
              </div>
            )}

            {messages.map((msg) =>
              msg.role === 'user' ? (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-[22px] rounded-tr-md bg-[#E1D0F7] px-4 py-3 text-sm font-bold leading-relaxed text-[#37304F] shadow-[0_6px_16px_rgba(167,122,219,0.16)] sm:max-w-[75%]">
                    {msg.content}
                  </div>
                </div>
              ) : (
                <div key={msg.id} className="flex items-start gap-3">
                  <div className="mt-0.5 shrink-0">
                    <GenieMascot size={46} />
                  </div>
                  <div className="min-w-0 max-w-[85%] space-y-2.5 sm:max-w-[78%]">
                    {msg.toolSteps && msg.toolSteps.length > 0 && (
                      <div className="flex flex-col items-start gap-2">
                        {msg.toolSteps.map((step) => (
                          <ToolStepPill key={step.id} step={step} />
                        ))}
                      </div>
                    )}

                    {(msg.content ||
                      (streaming && msg.id === messages[messages.length - 1]?.id)) && (
                      <div
                        className={`rounded-[22px] rounded-tl-md border px-4 py-3 text-sm font-semibold leading-relaxed whitespace-pre-wrap shadow-[0_6px_18px_rgba(55,48,79,0.05)] ${
                          msg.error
                            ? 'border-[#F5D2D8] bg-[#FFF5F6] text-[#8F3342]'
                            : 'border-[#F0E8F5] bg-white text-[#37304F]'
                        }`}
                      >
                        {msg.content ? (
                          stripMarkdown(msg.content)
                        ) : (
                          <span className="inline-flex items-center gap-2 text-[#777181]">
                            <Sparkles className="h-4 w-4 animate-pulse text-[#A77ADB]" />
                            Genie is thinking…
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ),
            )}

            <div ref={endOfMessagesRef} />
          </div>

          {streamError && (
            <div
              role="alert"
              className="mb-3 flex items-center gap-2 rounded-2xl border border-[#F5D2D8] bg-[#FFF5F6] px-4 py-2.5 text-xs font-bold text-[#8F3342]"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{streamError}</span>
            </div>
          )}

          {(totalItemCount > 0 || activeOrder !== null) && (
            <button
              type="button"
              onClick={() => setMobileCartOpen(true)}
              className="mb-3 flex w-full items-center justify-between rounded-2xl border border-[#DFCFF2] bg-[#F5EEFC] px-4 py-2.5 text-left text-xs font-extrabold text-[#47346B] shadow-sm lg:hidden cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-[#9A6FD3]" />
                {showingOrderOnMobile
                  ? `Order ${activeOrder.status.replace(/_/g, ' ')}`
                  : `${totalItemCount} item${totalItemCount === 1 ? '' : 's'} in cart`}
              </span>
              <span>
                ₹
                {(showingOrderOnMobile ? activeOrder.totalAmount : cart.totalAmount).toLocaleString(
                  'en-IN',
                )}{' '}
                · View
              </span>
            </button>
          )}

          <form
            onSubmit={handleFormSubmit}
            className="sticky bottom-3 mt-auto flex items-center gap-2 rounded-full border border-[#E8E1ED] bg-white p-2 pl-5 shadow-[0_12px_30px_rgba(55,48,79,0.08)] focus-within:border-[#A77ADB] focus-within:ring-2 focus-within:ring-[#A77ADB]/20"
          >
            <input
              id="chat-message-input"
              name="message"
              type="text"
              value={inputValue}
              onChange={(event) => setInputValue(event.target.value)}
              disabled={streaming || initializing}
              placeholder="Type your message…"
              aria-label="Message Genie"
              className="w-full bg-transparent text-sm font-semibold text-[#37304F] placeholder:font-medium placeholder:text-[#9D95AB] focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={streaming || initializing || !inputValue.trim()}
              aria-label="Send message"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#B58CE6] to-[#9668D2] text-white shadow-[0_6px_14px_rgba(154,107,211,0.34)] transition hover:brightness-[1.05] active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {streaming ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </button>
          </form>
        </section>

        <CartPanel
          cart={cart}
          preview={preview}
          pendingPreview={pendingPreview}
          activeOrder={activeOrder}
          highlightOrder={highlightOrder}
          busy={streaming}
          cancelling={cancellingOrder}
          cancelError={cancelError}
          onRequestPreview={handleRequestPreview}
          onFirstConfirm={handleFirstConfirm}
          onSecondConfirm={handleSecondConfirm}
          onCancelOrder={() => void handleCancelOrder()}
          mobileOpen={mobileCartOpen}
          onCloseMobile={() => setMobileCartOpen(false)}
        />
      </main>

      {placedModalOrder && (
        <OrderPlacedModal
          order={placedModalOrder}
          onTrackOrder={handleTrackOrder}
          onClose={() => setPlacedModalOrder(null)}
        />
      )}
    </div>
  );
}
