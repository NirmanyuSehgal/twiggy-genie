export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';
export type VegType = 'veg' | 'egg' | 'nonveg';
export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  diet: Diet;
  allergens: string[];
  default_budget: number;
  created_at: string;
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  sanitized_description: string;
  injection_detected: boolean;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km?: number;
  travel_minutes?: number;
  eta_minutes?: number;
  avg_price?: number;
  matching_dishes_count?: number;
  top_matching_dish?: {
    id: string;
    name: string;
    price: number;
    spice_level: number;
    veg_type: VegType;
    jain_friendly: boolean;
    eta_minutes: number;
    rating: number;
  };
}

export interface Dish {
  id: string;
  restaurant_id: string;
  restaurant_name?: string;
  restaurant_is_open?: boolean;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
  eta_minutes?: number;
  safe_for_user?: boolean;
  safety_reasons?: string[];
}

export interface CartItem {
  dish_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  unit_price: number;
  quantity: number;
  line_total: number;
  prep_minutes: number;
  rating: number;
  added_by?: string;
}

export interface CartSummary {
  restaurant_id: string | null;
  restaurant_name: string | null;
  restaurant_is_open: boolean | null;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  eta_minutes: number | null;
  delivery_address: string;
  exceeds_default_budget: boolean;
  requires_high_value_confirm: boolean;
}

export interface OrderPreview extends CartSummary {
  confirmation_id: string;
  expires_at: string;
  warning?: string;
}

export interface Order {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  status: OrderStatus;
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  delivery_address: string;
  eta_minutes: number;
  confirmation_id: string;
  status_history: { status: OrderStatus; timestamp: string; note?: string }[];
  created_at: string;
  updated_at: string;
  can_cancel: boolean;
}

export interface ToolTraceItem {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  result_summary: string;
  status: 'ok' | 'blocked' | 'error';
  latency_ms: number;
  data?: unknown;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant' | 'system_event';
  content: string;
  tool_trace?: ToolTraceItem[];
  preview?: OrderPreview | null;
  suggestions?: string[];
  created_at: string;
}

export interface GroupOrder {
  code: string;
  host_user_id: string;
  host_name: string;
  restaurant_id: string;
  restaurant_name: string;
  city: string;
  status: 'OPEN' | 'CHECKED_OUT' | 'CANCELLED';
  items: Array<{
    id: string;
    participant_name: string;
    dish_id: string;
    dish_name: string;
    veg_type: VegType;
    unit_price: number;
    quantity: number;
    line_total: number;
  }>;
  subtotal: number;
  total_items: number;
  created_at: string;
}
