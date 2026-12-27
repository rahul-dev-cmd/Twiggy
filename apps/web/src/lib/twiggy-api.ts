import {
  ALLERGENS,
  CITIES,
  DIETS,
  type Allergen,
  type City,
  type Diet,
  type OrderStatus,
  type PublicUser,
  type VegType,
} from '@twiggy/shared';
import { API_BASE_URL, clearStoredToken, getStoredToken, logout } from './auth';

export {
  CITIES,
  DIETS,
  ALLERGENS,
  type Allergen,
  type City,
  type Diet,
  type OrderStatus,
  type PublicUser,
};

export const DIET_LABELS: Record<Diet, string> = {
  veg: 'Veg',
  nonveg: 'Non-Veg',
  jain: 'Jain',
  eggetarian: 'Eggetarian',
};

export const ALLERGEN_LABELS: Record<Allergen, string> = {
  dairy: 'Dairy',
  gluten: 'Gluten',
  soy: 'Soy',
  peanut: 'Peanut',
  tree_nut: 'Tree Nut',
  egg: 'Egg',
  shellfish: 'Shellfish',
};

export const COLD_START_NOTICE_MS = 4000;

export type ConfirmAction = 'confirm_preview' | 'confirm_high_value';

export interface UpdateProfilePayload {
  address: string;
  city: City;
  diet: Diet;
  allergens: Allergen[];
  defaultBudget: number | null;
}

export interface ServerRestaurantSummary {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  isOpen?: boolean;
  closed?: boolean;
}

export interface ServerCartItem {
  dishId: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  prepMinutes: number;
  safe: boolean;
  unsafeReasons: Array<{ code: string; message: string; allergens?: string[] }>;
}

export interface ServerCart {
  restaurant: ServerRestaurantSummary | null;
  items: ServerCartItem[];
  totalAmount: number;
  etaMinutes: number | null;
  canOrder: boolean;
  warnings: string[];
  lastAction?: 'added' | 'updated' | 'removed';
}

export interface ServerPreviewItem {
  dishId: string;
  dishName: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  prepMinutes: number;
}

export interface ServerOrderPreview {
  confirmationId: string;
  expiresAt: string;
  restaurant: ServerRestaurantSummary;
  items: ServerPreviewItem[];
  totalAmount: number;
  etaMinutes: number;
  deliveryAddress: string;
  budget: number | null;
  exceedsBudget: boolean;
  requiresOverBudgetConfirm: boolean;
  requiresHighValueConfirm: boolean;
}

export interface ServerPendingPreview {
  confirmationId: string;
  totalAmount: number;
  requiresHighValue: boolean;
  requiresOverBudget: boolean;
  awaitingSecondYes: boolean;
  expiresAt: string;
}

export interface ServerOrderItem {
  dishId: string;
  dishName: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface ServerOrderEvent {
  status: OrderStatus;
  note: string | null;
  createdAt: string;
}

export interface ServerOrder {
  id: string;
  status: OrderStatus;
  canCancel: boolean;
  restaurant: ServerRestaurantSummary;
  totalAmount: number;
  deliveryAddress: string;
  etaMinutes: number;
  cancelledReason: string | null;
  createdAt: string;
  updatedAt: string;
  items: ServerOrderItem[];
  events: ServerOrderEvent[];
}

export interface ServerOrderListResponse {
  orders: ServerOrder[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface ServerAgentUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  costUsd: number | null;
  costEstimated: boolean;
  latencyMs: number;
}

export interface ToolStep {
  id: string;
  toolName: string;
  label: string;
  status: 'running' | 'done' | 'error' | 'blocked';
  detail?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolSteps?: ToolStep[];
  error?: boolean;
}

export const EMPTY_CART: ServerCart = {
  restaurant: null,
  items: [],
  totalAmount: 0,
  etaMinutes: null,
  canOrder: false,
  warnings: [],
};

const ACTIVE_ORDER_STATUS_SET = new Set<OrderStatus>([
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
]);

export function isOrderActive(status: OrderStatus): boolean {
  return ACTIVE_ORDER_STATUS_SET.has(status);
}

function conversationKey(userId: string): string {
  return `twiggy_conversation_${userId}`;
}

export function getStoredConversationId(userId: string): string | null {
  if (typeof window === 'undefined' || !userId) return null;
  try {
    return window.localStorage.getItem(conversationKey(userId));
  } catch {
    return null;
  }
}

export function setStoredConversationId(userId: string, conversationId: string): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(conversationKey(userId), conversationId);
  } catch {
    // Ignore storage errors.
  }
}

export function clearStoredConversationId(userId?: string): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.removeItem(conversationKey(userId));
  } catch {
    // Ignore storage errors.
  }
}

export class ApiError extends Error {
  status: number;
  code?: string;
  issues?: Array<{ path?: string; message: string }>;

  constructor(
    message: string,
    status: number,
    code?: string,
    issues?: Array<{ path?: string; message: string }>,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.issues = issues;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

async function parseErrorResponse(res: Response): Promise<ApiError> {
  try {
    const body: unknown = await res.json();
    if (isRecord(body)) {
      const message =
        typeof body.error === 'string'
          ? body.error
          : typeof body.message === 'string'
            ? body.message
            : `Request failed (${res.status})`;
      const code = typeof body.code === 'string' ? body.code : undefined;
      const issues = Array.isArray(body.issues)
        ? body.issues.filter(isRecord).map((issue) => ({
            path: typeof issue.path === 'string' ? issue.path : undefined,
            message: typeof issue.message === 'string' ? issue.message : 'Invalid value',
          }))
        : undefined;
      return new ApiError(message, res.status, code, issues);
    }
  } catch {
    // Non-JSON response body.
  }
  return new ApiError(`Request failed (${res.status})`, res.status);
}

export interface RequestHooks {
  signal?: AbortSignal;
  onColdStart?: (isColdStarting: boolean) => void;
}

async function authorizedFetch(
  path: string,
  init: RequestInit = {},
  hooks?: RequestHooks,
): Promise<Response> {
  const token = getStoredToken();
  if (!token) {
    throw new ApiError('Session expired. Please log in.', 401, 'UNAUTHORIZED');
  }

  let coldStartFired = false;
  const coldTimer = setTimeout(() => {
    coldStartFired = true;
    hooks?.onColdStart?.(true);
  }, COLD_START_NOTICE_MS);

  try {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const res = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers,
      signal: hooks?.signal,
    });

    if (res.status === 401) {
      clearStoredToken();
      throw new ApiError('Session expired. Please log in.', 401, 'UNAUTHORIZED');
    }

    if (!res.ok) {
      throw await parseErrorResponse(res);
    }

    return res;
  } finally {
    clearTimeout(coldTimer);
    if (coldStartFired) {
      hooks?.onColdStart?.(false);
    }
  }
}

export async function fetchMe(hooks?: RequestHooks): Promise<PublicUser> {
  const res = await authorizedFetch('/api/me', { method: 'GET' }, hooks);
  return (await res.json()) as PublicUser;
}

export async function patchMe(
  payload: UpdateProfilePayload,
  hooks?: RequestHooks,
): Promise<PublicUser> {
  // UpdateProfileSchema accepts empty string "" for address (NOT null) and non-null diet.
  const body = {
    address: payload.address.trim(),
    city: payload.city,
    diet: payload.diet,
    allergens: payload.allergens,
    defaultBudget: payload.defaultBudget,
  };
  const res = await authorizedFetch(
    '/api/me',
    {
      method: 'PATCH',
      body: JSON.stringify(body),
    },
    hooks,
  );
  return (await res.json()) as PublicUser;
}

export async function getCart(hooks?: RequestHooks): Promise<ServerCart> {
  const res = await authorizedFetch('/api/cart', { method: 'GET' }, hooks);
  return (await res.json()) as ServerCart;
}

export async function getLatestOrder(hooks?: RequestHooks): Promise<ServerOrder | null> {
  const res = await authorizedFetch('/api/orders?page=1&limit=1', { method: 'GET' }, hooks);
  const data = (await res.json()) as ServerOrderListResponse;
  return data.orders[0] ?? null;
}

export async function getOrderById(orderId: string, hooks?: RequestHooks): Promise<ServerOrder> {
  const res = await authorizedFetch(
    `/api/orders/${encodeURIComponent(orderId)}`,
    { method: 'GET' },
    hooks,
  );
  return (await res.json()) as ServerOrder;
}

export async function cancelOrder(
  orderId: string,
  reason?: string,
  hooks?: RequestHooks,
): Promise<ServerOrder> {
  const payload = reason?.trim() ? { reason: reason.trim() } : {};
  const res = await authorizedFetch(
    `/api/orders/${encodeURIComponent(orderId)}/cancel`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    hooks,
  );
  return (await res.json()) as ServerOrder;
}

export async function logoutSession(userId?: string): Promise<void> {
  clearStoredConversationId(userId);
  await logout();
}

export function formatToolLabel(toolName: string): string {
  const labels: Record<string, string> = {
    search_restaurants: 'Searching restaurants…',
    get_menu: 'Checking menu & dietary rules…',
    add_to_cart: 'Updating your cart…',
    view_cart: 'Loading your cart…',
    preview_order: 'Preparing order preview…',
    place_order: 'Placing your order…',
    track_order: 'Checking live order status…',
    cancel_order: 'Cancelling your order…',
  };
  return labels[toolName] ?? `${toolName.replace(/[_-]+/g, ' ')}…`;
}

function extractToolErrorSummary(output: unknown): string | undefined {
  if (!isRecord(output)) return undefined;
  const errObj = isRecord(output.error) ? output.error : output;
  if (typeof errObj.message === 'string') return errObj.message;
  return undefined;
}

export interface ChatStreamCallbacks {
  onTextDelta?: (text: string) => void;
  onToolCall?: (event: { toolName: string; input: Record<string, unknown> }) => void;
  onToolResult?: (event: {
    toolName: string;
    output: unknown;
    isError: boolean;
    blockedByGate?: boolean;
    detail?: string;
  }) => void;
  onCartUpdated?: (cart: ServerCart) => void;
  onPreviewReady?: (preview: ServerOrderPreview) => void;
  onOrderPlaced?: (order: ServerOrder) => void;
  onError?: (event: { code: string; message: string }) => void;
  onDone?: (event: {
    conversationId: string;
    pendingPreview: ServerPendingPreview | null;
    usage: ServerAgentUsage;
  }) => void;
  onColdStart?: (isColdStarting: boolean) => void;
}

export interface SendChatPayload {
  message: string;
  conversationId?: string | null;
  confirmAction?: ConfirmAction;
}

/**
 * Streams POST /api/chat over SSE matching the exact named events and payloads
 * emitted by apps/api/src/routes/chat.routes.ts.
 */
export async function streamChatMessage(
  payload: SendChatPayload,
  callbacks: ChatStreamCallbacks,
  signal?: AbortSignal,
): Promise<void> {
  const body: {
    message: string;
    conversationId?: string;
    confirmAction?: ConfirmAction;
  } = { message: payload.message };
  if (payload.conversationId) {
    body.conversationId = payload.conversationId;
  }
  if (payload.confirmAction) {
    body.confirmAction = payload.confirmAction;
  }

  const res = await authorizedFetch(
    '/api/chat',
    {
      method: 'POST',
      headers: {
        Accept: 'text/event-stream',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    },
    { signal, onColdStart: callbacks.onColdStart },
  );

  if (!res.body) {
    throw new ApiError('Streaming response body was empty.', 500);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const handleFrame = (eventName: string, rawData: string) => {
    const trimmed = rawData.trim();
    if (!trimmed) return;

    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      if (eventName === 'error') {
        callbacks.onError?.({ code: 'SSE_PARSE_ERROR', message: trimmed });
      }
      return;
    }

    if (!isRecord(parsed)) return;

    switch (eventName) {
      case 'text-delta': {
        if (typeof parsed.text === 'string' && parsed.text.length > 0) {
          callbacks.onTextDelta?.(parsed.text);
        }
        break;
      }

      case 'tool-call': {
        if (typeof parsed.toolName === 'string') {
          callbacks.onToolCall?.({
            toolName: parsed.toolName,
            input: isRecord(parsed.input) ? parsed.input : {},
          });
        }
        break;
      }

      case 'tool-result': {
        if (typeof parsed.toolName === 'string') {
          const isError = parsed.isError === true;
          const blockedByGate = parsed.blockedByGate === true;
          callbacks.onToolResult?.({
            toolName: parsed.toolName,
            output: parsed.output,
            isError,
            blockedByGate,
            detail: isError ? extractToolErrorSummary(parsed.output) : undefined,
          });
        }
        break;
      }

      case 'cart-updated': {
        if (isRecord(parsed.cart)) {
          callbacks.onCartUpdated?.(parsed.cart as unknown as ServerCart);
        }
        break;
      }

      case 'preview-ready': {
        if (isRecord(parsed.preview)) {
          callbacks.onPreviewReady?.(parsed.preview as unknown as ServerOrderPreview);
        }
        break;
      }

      case 'order-placed': {
        if (isRecord(parsed.order)) {
          callbacks.onOrderPlaced?.(parsed.order as unknown as ServerOrder);
        }
        break;
      }

      case 'error': {
        callbacks.onError?.({
          code: typeof parsed.code === 'string' ? parsed.code : 'AGENT_ERROR',
          message:
            typeof parsed.message === 'string'
              ? parsed.message
              : 'Something went wrong while talking to Genie.',
        });
        break;
      }

      case 'done': {
        if (typeof parsed.conversationId === 'string') {
          callbacks.onDone?.({
            conversationId: parsed.conversationId,
            pendingPreview: isRecord(parsed.pendingPreview)
              ? (parsed.pendingPreview as unknown as ServerPendingPreview)
              : null,
            usage: isRecord(parsed.usage)
              ? (parsed.usage as unknown as ServerAgentUsage)
              : {
                  inputTokens: null,
                  outputTokens: null,
                  totalTokens: null,
                  costUsd: null,
                  costEstimated: false,
                  latencyMs: 0,
                },
          });
        }
        break;
      }

      default:
        break;
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');

    let separatorIndex = buffer.indexOf('\n\n');
    while (separatorIndex !== -1) {
      const rawBlock = buffer.slice(0, separatorIndex);
      buffer = buffer.slice(separatorIndex + 2);

      let eventName = '';
      const dataLines: string[] = [];

      for (const line of rawBlock.split('\n')) {
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trimStart());
        }
      }

      if (eventName && dataLines.length > 0) {
        handleFrame(eventName, dataLines.join('\n'));
      }

      separatorIndex = buffer.indexOf('\n\n');
    }
  }

  if (buffer.trim()) {
    let eventName = '';
    const dataLines: string[] = [];
    for (const line of buffer.split('\n')) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
    }
    if (eventName && dataLines.length > 0) {
      handleFrame(eventName, dataLines.join('\n'));
    }
  }
}
