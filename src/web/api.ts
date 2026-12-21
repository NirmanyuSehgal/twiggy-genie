import type {
  CartSummary,
  ChatMessage,
  Dish,
  GroupOrder,
  Order,
  OrderPreview,
  Restaurant,
  ToolTraceItem,
  UserProfile,
} from '../shared/types';

const TOKEN_KEY = 'twiggy_genie_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || data.error || `HTTP ${res.status}`) as Error & {
      code?: string;
      status?: number;
      details?: unknown;
    };
    err.code = data.error;
    err.status = res.status;
    err.details = data.details;
    throw err;
  }
  return data as T;
}

export interface TimeOfDayContext {
  slot: string;
  greeting: string;
  suggestions: string[];
}

export interface UserPreferences {
  favorite_restaurants: Array<{ restaurant_id: string; restaurant_name: string; order_count: number }>;
  frequent_dishes: Array<{
    dish_id: string;
    name: string;
    restaurant_id: string;
    restaurant_name: string;
    count: number;
    last_price: number;
  }>;
  suggested_reorder: {
    restaurant_id: string;
    restaurant_name: string;
    dish_id: string;
    dish_name: string;
    message: string;
  } | null;
}

export const api = {
  health: () => apiFetch<{ ok: boolean; llm_mode: string; time_of_day: TimeOfDayContext }>('/api/health'),

  signup: (payload: {
    email: string;
    password: string;
    name: string;
    city: string;
    address?: string;
    diet: string;
    allergens: string[];
    default_budget: number;
  }) => apiFetch<{ user: UserProfile; token: string }>('/api/auth/signup', { method: 'POST', body: JSON.stringify(payload) }),

  login: (email: string, password: string) =>
    apiFetch<{ user: UserProfile; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  logout: () => apiFetch('/api/auth/logout', { method: 'POST' }),

  me: () =>
    apiFetch<{ user: UserProfile; preferences: UserPreferences; time_of_day: TimeOfDayContext }>('/api/auth/me'),

  updateProfile: (patch: Partial<UserProfile>) =>
    apiFetch<{ user: UserProfile }>('/api/auth/profile', { method: 'PATCH', body: JSON.stringify(patch) }),

  searchRestaurants: (params: Record<string, string | number | boolean | undefined>) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '' && v !== false) qs.set(k, String(v));
    }
    return apiFetch<{ restaurants: Restaurant[]; total_matched: number; applied_city: string | null }>(
      `/api/restaurants?${qs.toString()}`
    );
  },

  getMenu: (restaurantId: string, params: Record<string, string | number | boolean | undefined> = {}) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '' && v !== false) qs.set(k, String(v));
    }
    return apiFetch<{ restaurant: Restaurant; dishes: Dish[]; filtered_out_unsafe_count: number }>(
      `/api/restaurants/${encodeURIComponent(restaurantId)}/menu?${qs.toString()}`
    );
  },

  getCart: () => apiFetch<CartSummary>('/api/cart'),

  addToCart: (dish_id: string, quantity = 1, replace_restaurant = false) =>
    apiFetch<CartSummary>('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify({ dish_id, quantity, replace_restaurant }),
    }),

  updateCartQty: (dishId: string, quantity: number) =>
    apiFetch<CartSummary>(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    }),

  clearCart: () => apiFetch<CartSummary>('/api/cart', { method: 'DELETE' }),

  previewOrder: () => apiFetch<OrderPreview>('/api/orders/preview', { method: 'POST' }),

  placeOrder: (confirmation_id: string, confirm_high_value = false) =>
    apiFetch<Order>('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ confirmation_id, confirm_high_value }),
    }),

  listOrders: () => apiFetch<{ orders: Order[] }>('/api/orders'),

  cancelOrder: (id: string) =>
    apiFetch<Order>(`/api/orders/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: '{}' }),

  advanceOrder: (id: string) =>
    apiFetch<Order>(`/api/orders/${encodeURIComponent(id)}/advance`, { method: 'POST', body: '{}' }),

  listConversations: () =>
    apiFetch<{ conversations: Array<{ id: string; title: string; updated_at: string }> }>('/api/chat/conversations'),

  getMessages: (convId: string) =>
    apiFetch<{ messages: ChatMessage[] }>(`/api/chat/conversations/${encodeURIComponent(convId)}/messages`),

  createConversation: () => apiFetch<{ id: string }>('/api/chat/conversations', { method: 'POST' }),

  listGroupOrders: () => apiFetch<{ group_orders: GroupOrder[] }>('/api/group-orders'),

  createGroupOrder: (restaurant_id: string) =>
    apiFetch<GroupOrder>('/api/group-orders', { method: 'POST', body: JSON.stringify({ restaurant_id }) }),

  getGroupOrder: (code: string) =>
    apiFetch<{ group: GroupOrder; restaurant: Restaurant; dishes: Dish[] }>(
      `/api/group-orders/${encodeURIComponent(code)}`
    ),

  addGroupItem: (code: string, participant_name: string, dish_id: string, quantity = 1) =>
    apiFetch<GroupOrder>(`/api/group-orders/${encodeURIComponent(code)}/items`, {
      method: 'POST',
      body: JSON.stringify({ participant_name, dish_id, quantity }),
    }),

  removeGroupItem: (code: string, itemId: string) =>
    apiFetch<GroupOrder>(`/api/group-orders/${encodeURIComponent(code)}/items/${encodeURIComponent(itemId)}`, {
      method: 'DELETE',
    }),

  cancelGroupOrder: (code: string) =>
    apiFetch<GroupOrder>(`/api/group-orders/${encodeURIComponent(code)}/cancel`, { method: 'POST' }),

  importGroupOrder: (code: string) =>
    apiFetch<{ cart: CartSummary; skipped: Array<{ participant_name: string; dish_name: string; reason: string }> }>(
      `/api/group-orders/${encodeURIComponent(code)}/import`,
      { method: 'POST' }
    ),

  async streamChat(
    payload: { conversation_id?: string | null; message: string },
    handlers: {
      onToken?: (delta: string) => void;
      onToolCall?: (item: { id: string; tool: string; args: Record<string, unknown> }) => void;
      onToolResult?: (item: ToolTraceItem) => void;
      onCartUpdated?: (cart: CartSummary) => void;
      onPreview?: (preview: OrderPreview) => void;
      onOrderPlaced?: (order: Order) => void;
      onDone?: (result: { conversation_id: string; message: ChatMessage; preview: OrderPreview | null }) => void;
      onError?: (message: string) => void;
    }
  ): Promise<void> {
    const token = getStoredToken();
    const res = await fetch('/api/chat/stream', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok || !res.body) {
      handlers.onError?.(`Chat request failed (${res.status})`);
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const parts = buffer.split('\n\n');
      buffer = parts.pop() || '';

      for (const block of parts) {
        const lines = block.split('\n');
        let event = 'message';
        let dataStr = '';
        for (const line of lines) {
          if (line.startsWith('event:')) event = line.slice(6).trim();
          if (line.startsWith('data:')) dataStr += line.slice(5).trim();
        }
        if (!dataStr) continue;
        try {
          const data = JSON.parse(dataStr);
          if (event === 'token') handlers.onToken?.(data.delta || '');
          else if (event === 'tool_call') handlers.onToolCall?.(data);
          else if (event === 'tool_result') handlers.onToolResult?.(data);
          else if (event === 'cart_updated') handlers.onCartUpdated?.(data);
          else if (event === 'cart_preview') handlers.onPreview?.(data);
          else if (event === 'order_placed') handlers.onOrderPlaced?.(data);
          else if (event === 'done') handlers.onDone?.(data);
          else if (event === 'error') handlers.onError?.(data.message || 'Error');
        } catch {
          // ignore malformed event chunk
        }
      }
    }
  },
};
