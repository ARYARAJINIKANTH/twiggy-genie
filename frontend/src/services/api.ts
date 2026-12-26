/* Typed client for the Twiggy Genie REST API.
   Browser code only uses relative URLs; in dev Vite proxies /api to the
   backend, in production the same origin (or VITE_API_URL) serves it. */

export interface UserProfile {
  id: number;
  email: string;
  name: string;
  address: string;
  city: string;
  diet: string;
  allergens: string[];
  default_budget: number;
  preferred_cuisine: string;
  preferred_spice: string;
  lat?: number | null;
  lng?: number | null;
}

export interface Restaurant {
  // Official dataset IDs are strings: R001..R120.
  id: string;
  name: string;
  cuisine: string;
  city: string;
  area: string;
  rating: number;
  review_count: number;
  distance_km: number | null;
  lat?: number | null;
  lng?: number | null;
  open_hours?: string;
  price_band?: number;
  delivery_fee: number;
  min_order: number;
  is_open: boolean;
  description: string;
  tags: string[];
  image_url?: string;
  compatible_dish_count?: number;
  min_price?: number | null;
  min_eta_minutes?: number | null;
  eta_minutes?: number | null;
}

export interface Dish {
  // Official dataset IDs are strings: D0001..D3000.
  id: string;
  restaurant_id: string;
  restaurant_name?: string;
  cuisine?: string;
  name: string;
  description: string;
  price: number;
  is_veg: boolean;
  is_jain: boolean;
  is_eggetarian: boolean;
  veg_type?: string;
  jain_friendly?: boolean;
  spice_level: number;
  spice_label?: string;
  allergens: string[];
  prep_time_min: number;
  prep_minutes?: number;
  rating: number;
  is_bestseller?: boolean;
  calories?: number;
  image_url?: string;
  eta_minutes?: number;
  compatible?: boolean;
  score?: number;
  explanation?: string;
  safety_violations?: string[];
}

export interface CartItem {
  id: number;
  dish_id: string;
  restaurant_id: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  name: string;
  dish?: Dish;
}

export interface Cart {
  id: number;
  user_id: number;
  restaurant_id: string | null;
  restaurant_name: string | null;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  cart_hash?: string;
  budget_status: { budget: number | null; within_budget: boolean | null; over_by: number };
}

export interface Order {
  id: number;
  restaurant_id: string;
  restaurant_name: string;
  cuisine?: string;
  status: string;
  items: { id: number; dish_id: string | null; name: string; unit_price: number; quantity: number; line_total: number }[];
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  eta_minutes: number;
  estimated_delivery_at: string | null;
  created_at: string | null;
  timeline: { status: string; note: string; at: string | null }[];
}

export interface ToolTraceEntry {
  tool: string;
  arguments: Record<string, unknown>;
  status: string;
  result: Record<string, unknown>;
  latency_ms: number;
  /** How the call executed: "memory"/"http" = real MCP ClientSession, "internal" = in-process housekeeping. */
  transport?: string;
  via_mcp?: boolean;
}

export interface ChatResponse {
  reply: string;
  session_id: number;
  action: string | null;
  trace: ToolTraceEntry[];
  recommendations: Dish[];
  cart: Cart | null;
  preview: Record<string, unknown> | null;
  order: Order | null;
  pending_confirmation: boolean;
  constraints: Record<string, unknown>;
}

const BASE = (
  import.meta.env.VITE_API_URL || 'https://twiggy-genie-q8uu.onrender.com'
).replace(/\/+$/, '');

const TOKEN_KEY = 'twiggy_token';
/** Remember-me: persistent (localStorage) vs session-only (sessionStorage). */
export const getToken = () => localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
export const setToken = (t: string | null, remember = true) => {
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  if (!t) return;
  if (remember) localStorage.setItem(TOKEN_KEY, t);
  else sessionStorage.setItem(TOKEN_KEY, t);
};

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Fire-and-forget backend wake-up. The production backend runs on a
 * free-tier host that sleeps when idle; the first request after idle gets
 * a 502 while the instance boots (~30s). Pinging /api/health as soon as
 * the app loads starts that boot immediately instead of failing the
 * user's first real action.
 */
export function wakeBackend(): void {
  fetch(`${BASE}/api/health`).catch(() => undefined);
}

async function request<T>(path: string, options: RequestInit = {}, opts?: { transientRetry?: boolean }): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  // Reads retry through cold-start 502s. Order placement may retry ONCE on
  // a transient failure only opts-in: the confirmation ID is single-use and
  // consumed atomically server-side, so a retry can never double-order —
  // worst case it is rejected as already-used, which the UI explains.
  const maxRetries = opts?.transientRetry ? 1 : method === 'GET' || method === 'HEAD' ? 2 : 0;
  const backoff = [700, 1800];
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (attempt > 0) await sleep(backoff[attempt - 1] ?? 1200);
    const token = getToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string> | undefined),
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    let res: Response;
    try {
      res = await fetch(`${BASE}${path}`, { ...options, headers });
    } catch (err) {
      lastError = err; // network-level failure (incl. connection reset while the server wakes)
      continue;
    }
    const text = await res.text();
    let data: unknown = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
    if (res.ok) return data as T;

    const transient = res.status === 502 || res.status === 503 || res.status === 504;
    if (transient && attempt < maxRetries) {
      lastError = new ApiError('SERVER_WAKING', res.status, 'SERVER_WAKING');
      continue;
    }
    const err = data as { detail?: string; code?: string };
    if (transient) {
      throw new ApiError(
        'The kitchen is waking up (server cold start can take ~30s). Please wait a moment and try again.',
        res.status, 'SERVER_WAKING');
    }
    throw new ApiError(err?.detail || `Request failed (${res.status})`, res.status, err?.code);
  }
  throw new ApiError('Network error — please check your connection and try again.', 0, 'NETWORK_ERROR');
}

const qs = (params: Record<string, string | number | boolean | undefined | null>) => {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
};

export const api = {
  // auth
  signup: (body: Record<string, unknown>) =>
    request<{ access_token: string; user: UserProfile }>('/api/auth/signup', { method: 'POST', body: JSON.stringify(body) }),
  login: (email: string, password: string) =>
    request<{ access_token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  me: () => request<UserProfile>('/api/auth/me'),
  updateMe: (body: Record<string, unknown>) =>
    request<UserProfile>('/api/auth/me', { method: 'PATCH', body: JSON.stringify(body) }),
  evalToken: (body: Record<string, unknown>) =>
    request<{ token: string }>('/api/eval/token', { method: 'POST', body: JSON.stringify(body) }),

  // discovery
  restaurants: (params: Record<string, string | number | boolean | undefined | null>) =>
    request<{ restaurants: Restaurant[]; count: number }>(`/api/restaurants${qs(params)}`),
  restaurant: (id: string) => request<Restaurant>(`/api/restaurants/${id}`),
  menu: (id: string, params: Record<string, string | number | boolean | undefined | null> = {}) =>
    request<{ restaurant: Restaurant; dishes: Dish[]; count: number; effective_diet?: string }>(`/api/restaurants/${id}/menu${qs(params)}`),
  search: (params: Record<string, string | number | boolean | undefined | null>) =>
    request<{ dishes: Dish[]; restaurants: Restaurant[]; count: number }>(`/api/search${qs(params)}`),
  meta: () => request<{ cuisines: { name: string; restaurant_count: number }[]; cities: string[] }>('/api/cuisines'),

  // cart & orders
  cart: () => request<Cart>('/api/cart'),
  addToCart: (dish_id: string, quantity = 1) =>
    request<Cart>('/api/cart/items', { method: 'POST', body: JSON.stringify({ dish_id, quantity }) }),
  updateCartItem: (itemId: number, quantity: number) =>
    request<Cart>(`/api/cart/items/${itemId}`, { method: 'PATCH', body: JSON.stringify({ quantity }) }),
  removeCartItem: (itemId: number) => request<Cart>(`/api/cart/items/${itemId}`, { method: 'DELETE' }),
  clearCart: () => request<Cart>('/api/cart', { method: 'DELETE' }),
  previewOrder: () => request<Record<string, unknown>>('/api/orders/preview', { method: 'POST', body: JSON.stringify({}) }),
  placeOrder: (confirmation_id: string, additional_confirmation = false) =>
    request<Order>('/api/orders/place', { method: 'POST', body: JSON.stringify({ confirmation_id, additional_confirmation }) }, { transientRetry: true }),
  orders: () => request<{ orders: Order[]; count: number }>('/api/orders'),
  order: (id: number) => request<Order>(`/api/orders/${id}`),
  cancelOrder: (id: number) => request<Order>(`/api/orders/${id}/cancel`, { method: 'POST', body: JSON.stringify({}) }),

  // genie + lab
  chat: (message: string, session_id?: number | null) =>
    request<ChatResponse>('/api/chat', { method: 'POST', body: JSON.stringify({ message, session_id: session_id ?? undefined }) }),
  chatSessions: () => request<{ sessions: { id: number; title: string; created_at: string | null }[] }>('/api/chat/sessions'),
  labTraces: (sessionId: number) =>
    request<{ session_id: number; turns: { request: string; reply: string; trace: ToolTraceEntry[]; created_at: string | null }[] }>(
      `/api/lab/sessions/${sessionId}/traces`,
    ),
};

export const rs = (n: number | null | undefined) => {
  if (n === null || n === undefined) return '₹0';
  return `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: Number(n) % 1 ? 2 : 0 })}`;
};
