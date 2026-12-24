import { ZodError } from 'zod';
import { AppError } from '../errors.js';

export interface McpToolErrorPayload {
  code: string;
  message: string;
  hint: string;
  details?: Record<string, unknown>;
}

const ERROR_HINTS: Record<string, string> = {
  ALLERGEN_CONFLICT:
    'Do not add this dish. Offer a safe alternative from search_restaurants or get_menu that has safe=true.',
  DIET_CONFLICT:
    'Do not add this dish. Offer a dish matching the user diet from search_restaurants or get_menu.',
  RESTAURANT_CLOSED:
    'Tell the user this restaurant is closed and search open restaurants with search_restaurants.',
  CART_RESTAURANT_MISMATCH:
    'Tell the user which two restaurants conflict and ask before starting over with a different restaurant.',
  QUANTITY_LIMIT: 'Ask the user for a whole-number quantity between 1 and 10 per dish.',
  CART_LINE_LIMIT: 'Ask the user to remove an item before adding more distinct dishes.',
  EMPTY_CART: 'Add at least one safe dish with add_to_cart before calling preview_order.',
  CONFIRMATION_NOT_FOUND: 'Call preview_order to obtain a valid confirmationId for this user.',
  CONFIRMATION_EXPIRED:
    'Call preview_order again, show the updated summary to the user, and confirm before placing.',
  CONFIRMATION_USED: 'This confirmation was already used. Call preview_order for a new order.',
  CART_CHANGED:
    'Cart or prices changed after preview. Call preview_order again and confirm the new total with the user.',
  HIGH_VALUE_CONFIRMATION_REQUIRED:
    'Ask the user explicitly to confirm placing an order above ₹2,000, then retry place_order with confirmHighValue=true.',
  OVER_BUDGET_CONFIRMATION_REQUIRED:
    'Ask the user explicitly to confirm exceeding their default budget, then retry place_order with confirmOverBudget=true.',
  ORDER_NOT_CANCELLABLE:
    'Inform the user that cancellation is allowed only before OUT_FOR_DELIVERY.',
  RESTAURANT_NOT_FOUND: 'Check the restaurantId using search_restaurants.',
  DISH_NOT_FOUND: 'Use an exact dishId returned by get_menu or search_restaurants.',
  ORDER_NOT_FOUND: 'Verify the orderId belongs to the authenticated user.',
  VALIDATION_ERROR: 'Check the tool input parameters and retry.',
};

export function toMcpToolError(err: unknown) {
  let payload: McpToolErrorPayload;

  if (err instanceof AppError) {
    payload = {
      code: err.code,
      message: err.message,
      hint: ERROR_HINTS[err.code] ?? 'Explain the error to the user and choose a safe next step.',
      ...(err.details ? { details: err.details } : {}),
    };
  } else if (err instanceof ZodError) {
    payload = {
      code: 'VALIDATION_ERROR',
      message: 'Invalid tool arguments.',
      hint: ERROR_HINTS.VALIDATION_ERROR!,
      details: {
        issues: err.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      },
    };
  } else {
    payload = {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred while processing the request.',
      hint: 'Retry the request or inform the user if the issue persists.',
    };
  }

  return {
    isError: true as const,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(payload),
      },
    ],
  };
}
