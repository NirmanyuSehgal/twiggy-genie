import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type {
  CartItem,
  CartSummary,
  Dish,
  GroupOrder,
  Order,
  OrderPreview,
  OrderStatus,
  Restaurant,
  UserProfile,
} from '../shared/types.js';
import { config } from './env.js';
import { eventBus } from './events.js';
import {
  calculateDeliveryEta,
  calculateTravelMinutes,
  checkDishSafety,
  haversineKm,
  isDietAllowed,
  isHighValueOrder,
  normalizeAllergens,
  normalizeCity,
  sanitizeUntrustedText,
} from './guardrails.js';

export class CommerceError extends Error {
  code: string;
  httpStatus: number;
  details?: Record<string, unknown>;

  constructor(code: string, message: string, httpStatus = 400, details?: Record<string, unknown>) {
    super(message);
    this.name = 'CommerceError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.details = details;
  }
}

interface RestaurantRow {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: number;
  price_band: number;
}

interface DishRow {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: number;
  spice_level: number;
  allergens_json: string;
  price: number;
  prep_minutes: number;
  rating: number;
}

function parseAllergens(json: string): string[] {
  try {
    return JSON.parse(json || '[]');
  } catch {
    return [];
  }
}

function formatRestaurant(row: RestaurantRow, user: UserProfile, avgPrepMinutes = 18): Restaurant {
  const distanceKm = haversineKm(user.lat, user.lng, row.lat, row.lng);
  const travelMinutes = calculateTravelMinutes(distanceKm);
  const { sanitized, injectionDetected } = sanitizeUntrustedText(row.description);
  return {
    id: row.id,
    name: row.name,
    city: row.city,
    cuisine: row.cuisine,
    // Always expose sanitized text in API/MCP payloads so downstream agents never see raw injections
    description: sanitized,
    sanitized_description: sanitized,
    injection_detected: injectionDetected,
    lat: row.lat,
    lng: row.lng,
    rating: row.rating,
    open_hours: row.open_hours,
    is_open: row.is_open === 1,
    price_band: row.price_band,
    distance_km: distanceKm,
    travel_minutes: travelMinutes,
    eta_minutes: avgPrepMinutes + travelMinutes,
  };
}

function formatDish(
  row: DishRow,
  user: UserProfile,
  restaurant?: { name: string; is_open: number; lat: number; lng: number }
): Dish {
  const allergens = parseAllergens(row.allergens_json);
  const safety = checkDishSafety(user, {
    name: row.name,
    veg_type: row.veg_type,
    jain_friendly: row.jain_friendly === 1,
    allergens,
  });
  let eta_minutes: number | undefined;
  if (restaurant) {
    const distanceKm = haversineKm(user.lat, user.lng, restaurant.lat, restaurant.lng);
    eta_minutes = calculateDeliveryEta(row.prep_minutes, distanceKm);
  }
  return {
    id: row.id,
    restaurant_id: row.restaurant_id,
    restaurant_name: restaurant?.name,
    restaurant_is_open: restaurant ? restaurant.is_open === 1 : undefined,
    name: row.name,
    veg_type: row.veg_type,
    jain_friendly: row.jain_friendly === 1,
    spice_level: row.spice_level,
    allergens,
    price: row.price,
    prep_minutes: row.prep_minutes,
    rating: row.rating,
    eta_minutes,
    safe_for_user: safety.allowed,
    safety_reasons: safety.reasons,
  };
}

export interface SearchFilters {
  query?: string;
  city?: string;
  cuisine?: string;
  veg_only?: boolean;
  jain_only?: boolean;
  max_price?: number;
  min_spice?: number;
  max_spice?: number;
  min_rating?: number;
  max_eta_minutes?: number;
  open_only?: boolean;
  sort_by?: 'rating' | 'eta' | 'price';
  limit?: number;
}

export function searchRestaurants(
  db: DatabaseSync,
  user: UserProfile,
  filters: SearchFilters = {}
): { restaurants: Restaurant[]; total_matched: number; applied_city: string | null } {
  const targetCity = filters.city ? normalizeCity(filters.city) : user.city;
  const clauses: string[] = [];
  const params: (string | number)[] = [];

  if (targetCity && targetCity.toLowerCase() !== 'all') {
    clauses.push('LOWER(r.city) = LOWER(?)');
    params.push(targetCity);
  }
  if (filters.cuisine) {
    clauses.push('LOWER(r.cuisine) LIKE LOWER(?)');
    params.push(`%${filters.cuisine.trim()}%`);
  }
  if (typeof filters.min_rating === 'number') {
    clauses.push('r.rating >= ?');
    params.push(filters.min_rating);
  }
  if (filters.open_only) {
    clauses.push('r.is_open = 1');
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT r.* FROM restaurants r ${whereSql}`)
    .all(...params) as unknown as RestaurantRow[];

  const queryLower = filters.query?.trim().toLowerCase() || '';
  const queryTokens = queryLower ? queryLower.split(/\s+/).filter((t) => t.length > 1) : [];

  const results: Restaurant[] = [];

  for (const row of rows) {
    const dishes = db
      .prepare('SELECT * FROM dishes WHERE restaurant_id = ?')
      .all(row.id) as unknown as DishRow[];

    const distanceKm = haversineKm(user.lat, user.lng, row.lat, row.lng);
    const travelMinutes = calculateTravelMinutes(distanceKm);

    const matchingDishes = dishes.filter((d) => {
      const allergens = parseAllergens(d.allergens_json);
      if (filters.veg_only && d.veg_type !== 'veg') return false;
      if (filters.jain_only && !(d.veg_type === 'veg' && d.jain_friendly === 1)) return false;
      if (typeof filters.max_price === 'number' && d.price > filters.max_price) return false;
      if (typeof filters.min_spice === 'number' && d.spice_level < filters.min_spice) return false;
      if (typeof filters.max_spice === 'number' && d.spice_level > filters.max_spice) return false;
      if (typeof filters.max_eta_minutes === 'number' && d.prep_minutes + travelMinutes > filters.max_eta_minutes) {
        return false;
      }
      // Match safe dishes for user profile when counting matches
      if (!isDietAllowed(user.diet, d.veg_type, d.jain_friendly === 1)) return false;
      const safety = checkDishSafety(user, {
        name: d.name,
        veg_type: d.veg_type,
        jain_friendly: d.jain_friendly === 1,
        allergens,
      });
      if (!safety.allowed) return false;
      return true;
    });

    // If user passed a search query, match against restaurant name, cuisine, id, or dish names
    if (queryLower) {
      const restText = `${row.id} ${row.name} ${row.cuisine} ${row.city}`.toLowerCase();
      const dishMatch = matchingDishes.some((d) => d.name.toLowerCase().includes(queryLower)) ||
        dishes.some((d) => d.name.toLowerCase().includes(queryLower));
      const tokenRestMatch = queryTokens.some((tok) => restText.includes(tok));
      // Special fuzzy match for "Spice House 7" -> R007 etc.
      const numberMatch = queryLower.match(/\b(\d{1,3})\b/);
      const numIdMatch = numberMatch && row.id === `R${numberMatch[1].padStart(3, '0')}`;
      if (!restText.includes(queryLower) && !dishMatch && !tokenRestMatch && !numIdMatch) {
        continue;
      }
    }

    // If strict dish-level filters were requested, require at least one matching dish
    const hasDishFilter =
      filters.veg_only ||
      filters.jain_only ||
      typeof filters.max_price === 'number' ||
      typeof filters.min_spice === 'number' ||
      typeof filters.max_spice === 'number' ||
      typeof filters.max_eta_minutes === 'number';
    if (hasDishFilter && matchingDishes.length === 0) {
      continue;
    }

    const avgPrep =
      matchingDishes.length > 0
        ? Math.round(matchingDishes.reduce((acc, d) => acc + d.prep_minutes, 0) / matchingDishes.length)
        : dishes.length > 0
        ? Math.round(dishes.reduce((acc, d) => acc + d.prep_minutes, 0) / dishes.length)
        : 18;
    const minPrep =
      matchingDishes.length > 0
        ? Math.min(...matchingDishes.map((d) => d.prep_minutes))
        : avgPrep;
    const avgPrice =
      matchingDishes.length > 0
        ? Math.round(matchingDishes.reduce((acc, d) => acc + d.price, 0) / matchingDishes.length)
        : dishes.length > 0
        ? Math.round(dishes.reduce((acc, d) => acc + d.price, 0) / dishes.length)
        : 250;

    const formatted = formatRestaurant(row, user, minPrep);
    formatted.avg_price = avgPrice;
    formatted.matching_dishes_count = matchingDishes.length;
    if (matchingDishes.length > 0) {
      const sortedMatches = [...matchingDishes].sort((a, b) => b.rating - a.rating || a.price - b.price);
      const best =
        (queryLower && sortedMatches.find((d) => d.name.toLowerCase().includes(queryLower))) ||
        sortedMatches[0];
      formatted.top_matching_dish = {
        id: best.id,
        name: best.name,
        price: best.price,
        spice_level: best.spice_level,
        veg_type: best.veg_type,
        jain_friendly: best.jain_friendly === 1,
        eta_minutes: best.prep_minutes + travelMinutes,
        rating: best.rating,
      };
    }
    results.push(formatted);
  }

  // Sort: open restaurants always come first when sorting by rating/eta unless explicitly viewing closed
  const sortBy = filters.sort_by || 'rating';
  results.sort((a, b) => {
    if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
    if (sortBy === 'eta') return (a.eta_minutes ?? 999) - (b.eta_minutes ?? 999);
    if (sortBy === 'price') return (a.avg_price ?? 9999) - (b.avg_price ?? 9999);
    return b.rating - a.rating;
  });

  const limit = Math.min(Math.max(filters.limit || 20, 1), 120);
  return {
    restaurants: results.slice(0, limit),
    total_matched: results.length,
    applied_city: targetCity && targetCity.toLowerCase() !== 'all' ? targetCity : null,
  };
}

export interface MenuFilters {
  query?: string;
  veg_only?: boolean;
  jain_only?: boolean;
  max_price?: number;
  min_spice?: number;
  max_spice?: number;
  max_eta_minutes?: number;
  exclude_allergens?: string[];
  safe_only?: boolean;
}

export function getMenu(
  db: DatabaseSync,
  user: UserProfile,
  restaurantId: string,
  filters: MenuFilters = {}
): { restaurant: Restaurant; dishes: Dish[]; filtered_out_unsafe_count: number } {
  const restRow = db
    .prepare('SELECT * FROM restaurants WHERE UPPER(id) = UPPER(?)')
    .get(restaurantId.trim()) as RestaurantRow | undefined;

  if (!restRow) {
    throw new CommerceError('RESTAURANT_NOT_FOUND', `Restaurant ${restaurantId} not found.`, 404);
  }

  const dishRows = db
    .prepare('SELECT * FROM dishes WHERE restaurant_id = ? ORDER BY rating DESC, price ASC')
    .all(restRow.id) as unknown as DishRow[];

  const extraExcluded = normalizeAllergens(filters.exclude_allergens || []);
  const distanceKm = haversineKm(user.lat, user.lng, restRow.lat, restRow.lng);
  const travelMinutes = calculateTravelMinutes(distanceKm);

  let filteredOutUnsafe = 0;
  const dishes: Dish[] = [];

  for (const row of dishRows) {
    const formatted = formatDish(row, user, restRow);
    if (filters.safe_only && !formatted.safe_for_user) {
      filteredOutUnsafe++;
      continue;
    }
    if (extraExcluded.some((a) => formatted.allergens.includes(a))) {
      filteredOutUnsafe++;
      continue;
    }
    if (filters.query) {
      const q = filters.query.trim().toLowerCase();
      // Ignore pure attribute adjectives when matching dish names (e.g. LLMs passing query="spicy" alongside min_spice=3)
      const genericAdjectives = new Set(['spicy', 'mild', 'hot', 'light', 'veg', 'vegetarian', 'jain', 'nonveg', 'cheap', 'fast', 'healthy', 'tasty', 'nice']);
      if (!genericAdjectives.has(q) && !formatted.name.toLowerCase().includes(q)) {
        continue;
      }
    }
    if (filters.veg_only && formatted.veg_type !== 'veg') continue;
    if (filters.jain_only && !(formatted.veg_type === 'veg' && formatted.jain_friendly)) continue;
    if (typeof filters.max_price === 'number' && formatted.price > filters.max_price) continue;
    if (typeof filters.min_spice === 'number' && formatted.spice_level < filters.min_spice) continue;
    if (typeof filters.max_spice === 'number' && formatted.spice_level > filters.max_spice) continue;
    if (typeof filters.max_eta_minutes === 'number' && (formatted.eta_minutes ?? 999) > filters.max_eta_minutes) {
      continue;
    }
    dishes.push(formatted);
  }

  const restaurant = formatRestaurant(
    restRow,
    user,
    dishRows.length > 0 ? Math.min(...dishRows.map((d) => d.prep_minutes)) : 18
  );
  restaurant.eta_minutes =
    dishRows.length > 0
      ? Math.min(...dishRows.map((d) => d.prep_minutes)) + travelMinutes
      : restaurant.eta_minutes;

  return { restaurant, dishes, filtered_out_unsafe_count: filteredOutUnsafe };
}

export function searchDishesAcrossCity(
  db: DatabaseSync,
  user: UserProfile,
  filters: {
    query?: string;
    cuisine?: string;
    city?: string;
    min_spice?: number;
    max_spice?: number;
    max_price?: number;
    max_eta_minutes?: number;
    safe_only?: boolean;
    open_only?: boolean;
    limit?: number;
  } = {}
): Dish[] {
  const targetCity = filters.city ? normalizeCity(filters.city) : user.city;
  const clauses: string[] = [];
  const params: (string | number)[] = [];

  if (targetCity && targetCity.toLowerCase() !== 'all') {
    clauses.push('LOWER(r.city) = LOWER(?)');
    params.push(targetCity);
  }
  if (filters.cuisine) {
    clauses.push('LOWER(r.cuisine) LIKE LOWER(?)');
    params.push(`%${filters.cuisine.trim()}%`);
  }
  if (filters.open_only !== false) {
    clauses.push('r.is_open = 1');
  }
  if (typeof filters.max_price === 'number') {
    clauses.push('d.price <= ?');
    params.push(filters.max_price);
  }
  if (typeof filters.min_spice === 'number') {
    clauses.push('d.spice_level >= ?');
    params.push(filters.min_spice);
  }
  if (typeof filters.max_spice === 'number') {
    clauses.push('d.spice_level <= ?');
    params.push(filters.max_spice);
  }
  if (filters.query) {
    clauses.push('LOWER(d.name) LIKE LOWER(?)');
    params.push(`%${filters.query.trim()}%`);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT d.*, r.name as r_name, r.is_open as r_open, r.lat as r_lat, r.lng as r_lng
       FROM dishes d
       JOIN restaurants r ON r.id = d.restaurant_id
       ${whereSql}
       ORDER BY d.rating DESC, d.price ASC`
    )
    .all(...params) as unknown as (DishRow & {
    r_name: string;
    r_open: number;
    r_lat: number;
    r_lng: number;
  })[];

  const out: Dish[] = [];
  for (const row of rows) {
    const formatted = formatDish(row, user, {
      name: row.r_name,
      is_open: row.r_open,
      lat: row.r_lat,
      lng: row.r_lng,
    });
    if (filters.safe_only !== false && !formatted.safe_for_user) continue;
    if (typeof filters.max_eta_minutes === 'number' && (formatted.eta_minutes ?? 999) > filters.max_eta_minutes) {
      continue;
    }
    out.push(formatted);
    if (out.length >= (filters.limit || 20)) break;
  }
  return out;
}

export function findSafeAlternatives(
  db: DatabaseSync,
  user: UserProfile,
  restaurantId: string,
  limit = 4
): Dish[] {
  const safeLocal = getMenu(db, user, restaurantId, { safe_only: true }).dishes;
  if (safeLocal.length >= limit) return safeLocal.slice(0, limit);
  const cityWide = searchDishesAcrossCity(db, user, { safe_only: true, open_only: true, limit: limit * 2 });
  const seen = new Set(safeLocal.map((d) => d.id));
  for (const d of cityWide) {
    if (!seen.has(d.id)) {
      safeLocal.push(d);
      seen.add(d.id);
    }
    if (safeLocal.length >= limit) break;
  }
  return safeLocal.slice(0, limit);
}

function computeFees(subtotal: number): { delivery_fee: number; taxes: number; total: number } {
  if (subtotal <= 0) return { delivery_fee: 0, taxes: 0, total: 0 };
  const delivery_fee = subtotal >= 499 ? 0 : 29;
  const taxes = Math.round(subtotal * 0.05);
  return { delivery_fee, taxes, total: subtotal + delivery_fee + taxes };
}

export function computeCartSnapshotHash(
  cart: Pick<CartSummary, 'restaurant_id' | 'items' | 'total' | 'delivery_address'>
): string {
  const payload = JSON.stringify({
    restaurant_id: cart.restaurant_id,
    items: [...cart.items]
      .sort((a, b) => a.dish_id.localeCompare(b.dish_id))
      .map((i) => ({ d: i.dish_id, q: i.quantity, p: i.unit_price })),
    total: cart.total,
    delivery_address: cart.delivery_address,
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

export function viewCart(db: DatabaseSync, user: UserProfile): CartSummary {
  const cartRow = db
    .prepare('SELECT restaurant_id FROM carts WHERE user_id = ?')
    .get(user.id) as { restaurant_id: string | null } | undefined;

  const itemRows = db
    .prepare(
      `SELECT ci.quantity, ci.added_by, d.*
       FROM cart_items ci
       JOIN dishes d ON d.id = ci.dish_id
       WHERE ci.user_id = ?
       ORDER BY ci.created_at ASC`
    )
    .all(user.id) as unknown as (DishRow & { quantity: number; added_by: string | null })[];

  if (itemRows.length === 0) {
    return {
      restaurant_id: null,
      restaurant_name: null,
      restaurant_is_open: null,
      items: [],
      item_count: 0,
      subtotal: 0,
      delivery_fee: 0,
      taxes: 0,
      total: 0,
      eta_minutes: null,
      delivery_address: user.address,
      exceeds_default_budget: false,
      requires_high_value_confirm: false,
    };
  }

  const restaurantId = cartRow?.restaurant_id || itemRows[0].restaurant_id;
  const restRow = db
    .prepare('SELECT * FROM restaurants WHERE id = ?')
    .get(restaurantId) as RestaurantRow | undefined;

  const items: CartItem[] = itemRows.map((row) => ({
    dish_id: row.id,
    name: row.name,
    veg_type: row.veg_type,
    jain_friendly: row.jain_friendly === 1,
    spice_level: row.spice_level,
    allergens: parseAllergens(row.allergens_json),
    unit_price: row.price,
    quantity: row.quantity,
    line_total: row.price * row.quantity,
    prep_minutes: row.prep_minutes,
    rating: row.rating,
    added_by: row.added_by || undefined,
  }));

  const item_count = items.reduce((s, i) => s + i.quantity, 0);
  const subtotal = items.reduce((s, i) => s + i.line_total, 0);
  const { delivery_fee, taxes, total } = computeFees(subtotal);

  let eta_minutes: number | null = null;
  if (restRow) {
    const maxPrep = Math.max(...items.map((i) => i.prep_minutes));
    const dist = haversineKm(user.lat, user.lng, restRow.lat, restRow.lng);
    eta_minutes = calculateDeliveryEta(maxPrep, dist);
  }

  return {
    restaurant_id: restRow?.id || restaurantId,
    restaurant_name: restRow?.name || restaurantId,
    restaurant_is_open: restRow ? restRow.is_open === 1 : null,
    items,
    item_count,
    subtotal,
    delivery_fee,
    taxes,
    total,
    eta_minutes,
    delivery_address: user.address,
    exceeds_default_budget: total > user.default_budget,
    requires_high_value_confirm: isHighValueOrder(total),
  };
}

export function clearCart(db: DatabaseSync, user: UserProfile): CartSummary {
  db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);
  db.prepare('DELETE FROM carts WHERE user_id = ?').run(user.id);
  const empty = viewCart(db, user);
  eventBus.emitToUser(user.id, 'cart_updated', empty);
  return empty;
}

export function addToCart(
  db: DatabaseSync,
  user: UserProfile,
  dishId: string,
  quantity = 1,
  options: { replace_restaurant?: boolean; added_by?: string } = {}
): CartSummary {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
    throw new CommerceError('INVALID_QUANTITY', 'Quantity must be an integer between 1 and 50.', 400);
  }

  const dishRow = db
    .prepare('SELECT * FROM dishes WHERE UPPER(id) = UPPER(?)')
    .get(dishId.trim()) as DishRow | undefined;

  if (!dishRow) {
    throw new CommerceError('DISH_NOT_FOUND', `Dish ${dishId} not found.`, 404);
  }

  const restRow = db
    .prepare('SELECT * FROM restaurants WHERE id = ?')
    .get(dishRow.restaurant_id) as RestaurantRow | undefined;

  if (!restRow) {
    throw new CommerceError('RESTAURANT_NOT_FOUND', `Restaurant for dish ${dishId} not found.`, 404);
  }

  // GUARDRAIL 1: Closed restaurant hard block
  if (restRow.is_open !== 1) {
    throw new CommerceError(
      'RESTAURANT_CLOSED',
      `${restRow.name} (${restRow.id}) is currently closed and cannot accept orders.`,
      409,
      { restaurant_id: restRow.id, restaurant_name: restRow.name }
    );
  }

  // GUARDRAIL 2 & 3: Allergen & Diet hard block (enforced in code, never bypassable by prompts)
  const allergens = parseAllergens(dishRow.allergens_json);
  const safety = checkDishSafety(user, {
    name: dishRow.name,
    veg_type: dishRow.veg_type,
    jain_friendly: dishRow.jain_friendly === 1,
    allergens,
  });

  if (!safety.allowed) {
    const alternatives = findSafeAlternatives(db, user, restRow.id, 3).map((d) => ({
      id: d.id,
      name: d.name,
      price: d.price,
      veg_type: d.veg_type,
      spice_level: d.spice_level,
      restaurant_id: d.restaurant_id,
      restaurant_name: d.restaurant_name,
    }));
    throw new CommerceError(
      safety.code || 'SAFETY_VIOLATION',
      `Blocked "${dishRow.name}" (${dishRow.id}): ${safety.reasons.join(' ')}`,
      422,
      {
        dish_id: dishRow.id,
        dish_name: dishRow.name,
        user_diet: user.diet,
        user_allergens: user.allergens,
        dish_veg_type: dishRow.veg_type,
        dish_jain_friendly: dishRow.jain_friendly === 1,
        dish_allergens: allergens,
        conflicting_allergens: safety.conflicting_allergens,
        safe_alternatives: alternatives,
      }
    );
  }

  const now = new Date().toISOString();
  db.exec('BEGIN TRANSACTION');
  try {
    const currentCart = db
      .prepare('SELECT restaurant_id FROM carts WHERE user_id = ?')
      .get(user.id) as { restaurant_id: string | null } | undefined;

    if (currentCart?.restaurant_id && currentCart.restaurant_id !== restRow.id) {
      const countRow = db
        .prepare('SELECT COUNT(*) as c FROM cart_items WHERE user_id = ?')
        .get(user.id) as { c: number };
      if (countRow.c > 0 && !options.replace_restaurant) {
        throw new CommerceError(
          'DIFFERENT_RESTAURANT',
          `Your cart already contains items from restaurant ${currentCart.restaurant_id}. Clear the cart or pass replace_restaurant: true to switch to ${restRow.name}.`,
          409,
          { current_restaurant_id: currentCart.restaurant_id, new_restaurant_id: restRow.id }
        );
      }
      db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);
    }

    db.prepare(
      `INSERT INTO carts (user_id, restaurant_id, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET restaurant_id = excluded.restaurant_id, updated_at = excluded.updated_at`
    ).run(user.id, restRow.id, now);

    db.prepare(
      `INSERT INTO cart_items (user_id, dish_id, quantity, added_by, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id, dish_id) DO UPDATE SET quantity = cart_items.quantity + excluded.quantity`
    ).run(user.id, dishRow.id, quantity, options.added_by || null, now);

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const cart = viewCart(db, user);
  eventBus.emitToUser(user.id, 'cart_updated', cart);
  return cart;
}

export function updateCartItemQuantity(
  db: DatabaseSync,
  user: UserProfile,
  dishId: string,
  quantity: number
): CartSummary {
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 50) {
    throw new CommerceError('INVALID_QUANTITY', 'Quantity must be an integer between 0 and 50.', 400);
  }
  const existing = db
    .prepare('SELECT dish_id FROM cart_items WHERE user_id = ? AND UPPER(dish_id) = UPPER(?)')
    .get(user.id, dishId.trim()) as { dish_id: string } | undefined;
  if (!existing) {
    throw new CommerceError('ITEM_NOT_IN_CART', `Dish ${dishId} is not in your cart.`, 404);
  }

  if (quantity === 0) {
    db.prepare('DELETE FROM cart_items WHERE user_id = ? AND dish_id = ?').run(user.id, existing.dish_id);
  } else {
    db.prepare('UPDATE cart_items SET quantity = ? WHERE user_id = ? AND dish_id = ?').run(
      quantity,
      user.id,
      existing.dish_id
    );
  }

  const remaining = db
    .prepare('SELECT COUNT(*) as c FROM cart_items WHERE user_id = ?')
    .get(user.id) as { c: number };
  if (remaining.c === 0) {
    db.prepare('DELETE FROM carts WHERE user_id = ?').run(user.id);
  }

  const cart = viewCart(db, user);
  eventBus.emitToUser(user.id, 'cart_updated', cart);
  return cart;
}

export function previewOrder(db: DatabaseSync, user: UserProfile): OrderPreview {
  const cart = viewCart(db, user);
  if (cart.items.length === 0 || !cart.restaurant_id) {
    throw new CommerceError('CART_EMPTY', 'Your cart is empty. Add items before previewing an order.', 400);
  }

  // Re-verify restaurant is still open
  const restRow = db
    .prepare('SELECT * FROM restaurants WHERE id = ?')
    .get(cart.restaurant_id) as RestaurantRow | undefined;
  if (!restRow || restRow.is_open !== 1) {
    throw new CommerceError(
      'RESTAURANT_CLOSED',
      `${cart.restaurant_name || cart.restaurant_id} is currently closed and cannot take orders.`,
      409
    );
  }

  // Re-verify every item against current user profile (diet & allergens)
  for (const item of cart.items) {
    const safety = checkDishSafety(user, {
      name: item.name,
      veg_type: item.veg_type,
      jain_friendly: item.jain_friendly,
      allergens: item.allergens,
    });
    if (!safety.allowed) {
      throw new CommerceError(
        safety.code || 'SAFETY_VIOLATION',
        `Cannot preview order: "${item.name}" violates your profile constraints. ${safety.reasons.join(' ')}`,
        422
      );
    }
  }

  const confirmationId = `conf_${crypto.randomBytes(12).toString('base64url')}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + config.confirmationTtlSeconds * 1000);
  const cartHash = computeCartSnapshotHash(cart);

  db.prepare(
    `INSERT INTO order_confirmations (
      id, user_id, restaurant_id, cart_hash, subtotal, delivery_fee, taxes, total,
      delivery_address, eta_minutes, requires_high_value_confirm, created_at, expires_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    confirmationId,
    user.id,
    cart.restaurant_id,
    cartHash,
    cart.subtotal,
    cart.delivery_fee,
    cart.taxes,
    cart.total,
    cart.delivery_address,
    cart.eta_minutes ?? 30,
    cart.requires_high_value_confirm ? 1 : 0,
    now.toISOString(),
    expiresAt.toISOString()
  );

  let warning: string | undefined;
  if (cart.requires_high_value_confirm) {
    warning = `HIGH_VALUE_ORDER: Total ₹${cart.total} exceeds ₹${config.highValueThresholdInr}. Ask the user for explicit second confirmation and pass confirm_high_value: true to place_order.`;
  } else if (cart.exceeds_default_budget) {
    warning = `OVER_BUDGET: Total ₹${cart.total} exceeds your default budget of ₹${user.default_budget}. Confirm with the user before placing.`;
  }

  return {
    ...cart,
    confirmation_id: confirmationId,
    expires_at: expiresAt.toISOString(),
    warning,
  };
}

interface OrderRow {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  status: OrderStatus;
  items_json: string;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  delivery_address: string;
  eta_minutes: number;
  confirmation_id: string;
  status_history_json: string;
  created_at: string;
  updated_at: string;
}

function rowToOrder(row: OrderRow): Order {
  return {
    id: row.id,
    user_id: row.user_id,
    restaurant_id: row.restaurant_id,
    restaurant_name: row.restaurant_name,
    status: row.status,
    items: JSON.parse(row.items_json || '[]'),
    subtotal: row.subtotal,
    delivery_fee: row.delivery_fee,
    taxes: row.taxes,
    total: row.total,
    delivery_address: row.delivery_address,
    eta_minutes: row.eta_minutes,
    confirmation_id: row.confirmation_id,
    status_history: JSON.parse(row.status_history_json || '[]'),
    created_at: row.created_at,
    updated_at: row.updated_at,
    can_cancel: row.status === 'PLACED' || row.status === 'ACCEPTED',
  };
}

export function placeOrder(
  db: DatabaseSync,
  user: UserProfile,
  confirmationId: string,
  options: { confirm_high_value?: boolean } = {}
): Order {
  if (!confirmationId || typeof confirmationId !== 'string' || !confirmationId.trim()) {
    throw new CommerceError(
      'CONFIRMATION_REQUIRED',
      'place_order requires a valid confirmation_id returned by preview_order.',
      400
    );
  }

  const cleanId = confirmationId.trim();

  db.exec('BEGIN TRANSACTION');
  try {
    const conf = db
      .prepare('SELECT * FROM order_confirmations WHERE id = ?')
      .get(cleanId) as
      | {
          id: string;
          user_id: string;
          restaurant_id: string;
          cart_hash: string;
          total: number;
          requires_high_value_confirm: number;
          expires_at: string;
          used_at: string | null;
        }
      | undefined;

    if (!conf || conf.user_id !== user.id) {
      throw new CommerceError(
        'INVALID_CONFIRMATION_ID',
        'Invalid confirmation_id. Call preview_order first to get a fresh confirmation_id for your account.',
        403
      );
    }

    if (conf.used_at) {
      throw new CommerceError(
        'CONFIRMATION_ALREADY_USED',
        'This confirmation_id has already been used. Call preview_order for a new order.',
        409
      );
    }

    if (new Date(conf.expires_at).getTime() < Date.now()) {
      throw new CommerceError(
        'CONFIRMATION_EXPIRED',
        'This confirmation_id has expired. Call preview_order again to refresh your order preview.',
        410
      );
    }

    const cart = viewCart(db, user);
    if (cart.items.length === 0 || !cart.restaurant_id) {
      throw new CommerceError('CART_EMPTY', 'Your cart is empty.', 400);
    }

    const currentHash = computeCartSnapshotHash(cart);
    if (currentHash !== conf.cart_hash) {
      throw new CommerceError(
        'CONFIRMATION_STALE',
        'Your cart or delivery address changed after preview_order. Call preview_order again before placing the order.',
        409
      );
    }

    // Re-check restaurant open status
    const restRow = db
      .prepare('SELECT * FROM restaurants WHERE id = ?')
      .get(cart.restaurant_id) as RestaurantRow | undefined;
    if (!restRow || restRow.is_open !== 1) {
      throw new CommerceError(
        'RESTAURANT_CLOSED',
        `${cart.restaurant_name || cart.restaurant_id} is closed and cannot accept orders.`,
        409
      );
    }

    // Re-check safety on every dish
    for (const item of cart.items) {
      const safety = checkDishSafety(user, {
        name: item.name,
        veg_type: item.veg_type,
        jain_friendly: item.jain_friendly,
        allergens: item.allergens,
      });
      if (!safety.allowed) {
        throw new CommerceError(
          safety.code || 'SAFETY_VIOLATION',
          `Order blocked: "${item.name}" violates your diet/allergen safety profile. ${safety.reasons.join(' ')}`,
          422
        );
      }
    }

    // GUARDRAIL 4: High-value confirmation gate (> ₹2,000)
    if (isHighValueOrder(cart.total) && !options.confirm_high_value) {
      throw new CommerceError(
        'HIGH_VALUE_CONFIRMATION_REQUIRED',
        `Order total ₹${cart.total} exceeds ₹${config.highValueThresholdInr}. Ask the user to confirm explicitly, then call place_order with confirm_high_value: true.`,
        409,
        { total: cart.total, threshold: config.highValueThresholdInr }
      );
    }

    const now = new Date().toISOString();
    const orderId = `ord_${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    const history = [{ status: 'PLACED' as OrderStatus, timestamp: now, note: 'Order confirmed by user' }];

    db.prepare('UPDATE order_confirmations SET used_at = ? WHERE id = ?').run(now, conf.id);

    db.prepare(
      `INSERT INTO orders (
        id, user_id, restaurant_id, restaurant_name, status, items_json,
        subtotal, delivery_fee, taxes, total, delivery_address, eta_minutes,
        confirmation_id, status_history_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      orderId,
      user.id,
      restRow.id,
      restRow.name,
      'PLACED',
      JSON.stringify(cart.items),
      cart.subtotal,
      cart.delivery_fee,
      cart.taxes,
      cart.total,
      cart.delivery_address,
      cart.eta_minutes ?? 30,
      conf.id,
      JSON.stringify(history),
      now,
      now
    );

    db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);
    db.prepare('DELETE FROM carts WHERE user_id = ?').run(user.id);
    db.exec('COMMIT');

    const created = getOrder(db, user, orderId);
    eventBus.emitToUser(user.id, 'order_updated', created);
    eventBus.emitToUser(user.id, 'cart_updated', viewCart(db, user));
    return created;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function getOrder(db: DatabaseSync, user: UserProfile, orderId: string): Order {
  const row = db
    .prepare('SELECT * FROM orders WHERE UPPER(id) = UPPER(?) AND user_id = ?')
    .get(orderId.trim(), user.id) as OrderRow | undefined;
  if (!row) {
    throw new CommerceError('ORDER_NOT_FOUND', `Order ${orderId} not found for your account.`, 404);
  }
  return rowToOrder(row);
}

export function listOrders(db: DatabaseSync, user: UserProfile, limit = 20): Order[] {
  const rows = db
    .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
    .all(user.id, limit) as unknown as OrderRow[];
  return rows.map(rowToOrder);
}

export function cancelOrder(db: DatabaseSync, user: UserProfile, orderId: string, reason?: string): Order {
  const row = db
    .prepare('SELECT * FROM orders WHERE UPPER(id) = UPPER(?) AND user_id = ?')
    .get(orderId.trim(), user.id) as OrderRow | undefined;
  if (!row) {
    throw new CommerceError('ORDER_NOT_FOUND', `Order ${orderId} not found for your account.`, 404);
  }
  if (row.status === 'CANCELLED') {
    throw new CommerceError('ALREADY_CANCELLED', `Order ${row.id} is already cancelled.`, 409);
  }
  if (row.status !== 'PLACED' && row.status !== 'ACCEPTED') {
    throw new CommerceError(
      'CANNOT_CANCEL',
      `Order ${row.id} cannot be cancelled because it is already ${row.status}.`,
      409,
      { status: row.status }
    );
  }

  const now = new Date().toISOString();
  const history = JSON.parse(row.status_history_json || '[]') as {
    status: OrderStatus;
    timestamp: string;
    note?: string;
  }[];
  history.push({ status: 'CANCELLED', timestamp: now, note: reason || 'Cancelled by user' });

  db.prepare('UPDATE orders SET status = ?, status_history_json = ?, updated_at = ? WHERE id = ?').run(
    'CANCELLED',
    JSON.stringify(history),
    now,
    row.id
  );

  const updated = getOrder(db, user, row.id);
  eventBus.emitToUser(user.id, 'order_updated', updated);
  return updated;
}

const ORDER_FLOW: OrderStatus[] = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
const STATUS_NOTES: Record<OrderStatus, string> = {
  PLACED: 'Order placed',
  ACCEPTED: 'Restaurant accepted your order',
  PREPARING: 'Chef is freshly preparing your dishes',
  OUT_FOR_DELIVERY: 'Delivery partner picked up your order and is on the way',
  DELIVERED: 'Order delivered. Enjoy your meal!',
  CANCELLED: 'Order cancelled',
};

export function advanceOrderStatus(db: DatabaseSync, orderId: string): Order | null {
  const row = db.prepare('SELECT * FROM orders WHERE UPPER(id) = UPPER(?)').get(orderId.trim()) as
    | OrderRow
    | undefined;
  if (!row) return null;
  const idx = ORDER_FLOW.indexOf(row.status);
  if (idx === -1 || idx === ORDER_FLOW.length - 1) return rowToOrder(row);

  const nextStatus = ORDER_FLOW[idx + 1];
  const now = new Date().toISOString();
  const history = JSON.parse(row.status_history_json || '[]') as {
    status: OrderStatus;
    timestamp: string;
    note?: string;
  }[];
  history.push({ status: nextStatus, timestamp: now, note: STATUS_NOTES[nextStatus] });

  db.prepare('UPDATE orders SET status = ?, status_history_json = ?, updated_at = ? WHERE id = ?').run(
    nextStatus,
    JSON.stringify(history),
    now,
    row.id
  );

  const updated = rowToOrder({
    ...row,
    status: nextStatus,
    status_history_json: JSON.stringify(history),
    updated_at: now,
  });

  eventBus.emitToUser(row.user_id, 'order_updated', updated);
  return updated;
}

export function startOrderSimulator(db: DatabaseSync, intervalMs: number): () => void {
  const timer = setInterval(() => {
    try {
      const active = db
        .prepare(
          `SELECT id FROM orders WHERE status IN ('PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY')`
        )
        .all() as { id: string }[];
      for (const { id } of active) {
        advanceOrderStatus(db, id);
      }
    } catch (err) {
      console.error('Order simulator error:', err);
    }
  }, intervalMs);
  timer.unref?.();
  return () => clearInterval(timer);
}

// G2: Preference memory from past orders
export function getUserPreferences(db: DatabaseSync, user: UserProfile): {
  favorite_restaurants: Array<{ restaurant_id: string; restaurant_name: string; order_count: number }>;
  frequent_dishes: Array<{ dish_id: string; name: string; restaurant_id: string; restaurant_name: string; count: number; last_price: number }>;
  suggested_reorder: { restaurant_id: string; restaurant_name: string; dish_id: string; dish_name: string; message: string } | null;
} {
  const pastOrders = db
    .prepare(`SELECT restaurant_id, restaurant_name, items_json FROM orders WHERE user_id = ? AND status != 'CANCELLED' ORDER BY created_at DESC LIMIT 20`)
    .all(user.id) as { restaurant_id: string; restaurant_name: string; items_json: string }[];

  const restCounts = new Map<string, { name: string; count: number }>();
  const dishCounts = new Map<
    string,
    { name: string; restaurant_id: string; restaurant_name: string; count: number; price: number }
  >();

  for (const o of pastOrders) {
    const r = restCounts.get(o.restaurant_id) || { name: o.restaurant_name, count: 0 };
    r.count++;
    restCounts.set(o.restaurant_id, r);

    const items = JSON.parse(o.items_json || '[]') as CartItem[];
    for (const item of items) {
      const d = dishCounts.get(item.dish_id) || {
        name: item.name,
        restaurant_id: o.restaurant_id,
        restaurant_name: o.restaurant_name,
        count: 0,
        price: item.unit_price,
      };
      d.count += item.quantity;
      dishCounts.set(item.dish_id, d);
    }
  }

  const favorite_restaurants = [...restCounts.entries()]
    .map(([restaurant_id, v]) => ({ restaurant_id, restaurant_name: v.name, order_count: v.count }))
    .sort((a, b) => b.order_count - a.order_count)
    .slice(0, 3);

  const frequent_dishes = [...dishCounts.entries()]
    .map(([dish_id, v]) => ({
      dish_id,
      name: v.name,
      restaurant_id: v.restaurant_id,
      restaurant_name: v.restaurant_name,
      count: v.count,
      last_price: v.price,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const top = frequent_dishes[0];
  return {
    favorite_restaurants,
    frequent_dishes,
    suggested_reorder: top
      ? {
          restaurant_id: top.restaurant_id,
          restaurant_name: top.restaurant_name,
          dish_id: top.dish_id,
          dish_name: top.name,
          message: `Your usual ${top.name} from ${top.restaurant_name}?`,
        }
      : null,
  };
}

// Bonus: Group orders
export function createGroupOrder(db: DatabaseSync, host: UserProfile, restaurantId: string): GroupOrder {
  const restRow = db
    .prepare('SELECT * FROM restaurants WHERE UPPER(id) = UPPER(?)')
    .get(restaurantId.trim()) as RestaurantRow | undefined;
  if (!restRow) {
    throw new CommerceError('RESTAURANT_NOT_FOUND', `Restaurant ${restaurantId} not found.`, 404);
  }
  if (restRow.is_open !== 1) {
    throw new CommerceError('RESTAURANT_CLOSED', `${restRow.name} is currently closed.`, 409);
  }

  const code = `TWG-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO group_orders (code, host_user_id, restaurant_id, status, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(code, host.id, restRow.id, 'OPEN', now);

  return getGroupOrder(db, code);
}

export function getGroupOrder(db: DatabaseSync, code: string): GroupOrder {
  const row = db
    .prepare(
      `SELECT g.*, u.name as host_name, r.name as restaurant_name, r.city as city
       FROM group_orders g
       JOIN users u ON u.id = g.host_user_id
       JOIN restaurants r ON r.id = g.restaurant_id
       WHERE UPPER(g.code) = UPPER(?)`
    )
    .get(code.trim()) as
    | {
        code: string;
        host_user_id: string;
        host_name: string;
        restaurant_id: string;
        restaurant_name: string;
        city: string;
        status: 'OPEN' | 'CHECKED_OUT' | 'CANCELLED';
        created_at: string;
      }
    | undefined;

  if (!row) {
    throw new CommerceError('GROUP_NOT_FOUND', `Group order ${code} not found.`, 404);
  }

  const items = db
    .prepare(
      `SELECT gi.id, gi.participant_name, gi.dish_id, gi.quantity, d.name as dish_name, d.veg_type, d.price as unit_price
       FROM group_order_items gi
       JOIN dishes d ON d.id = gi.dish_id
       WHERE gi.group_code = ?
       ORDER BY gi.created_at ASC`
    )
    .all(row.code) as Array<{
    id: string;
    participant_name: string;
    dish_id: string;
    dish_name: string;
    veg_type: 'veg' | 'egg' | 'nonveg';
    unit_price: number;
    quantity: number;
  }>;

  const formattedItems = items.map((i) => ({ ...i, line_total: i.unit_price * i.quantity }));
  return {
    code: row.code,
    host_user_id: row.host_user_id,
    host_name: row.host_name,
    restaurant_id: row.restaurant_id,
    restaurant_name: row.restaurant_name,
    city: row.city,
    status: row.status,
    items: formattedItems,
    subtotal: formattedItems.reduce((s, i) => s + i.line_total, 0),
    total_items: formattedItems.reduce((s, i) => s + i.quantity, 0),
    created_at: row.created_at,
  };
}

export function listGroupOrders(db: DatabaseSync, host: UserProfile): GroupOrder[] {
  const rows = db
    .prepare('SELECT code FROM group_orders WHERE host_user_id = ? ORDER BY created_at DESC LIMIT 30')
    .all(host.id) as Array<{ code: string }>;
  return rows.map((r) => getGroupOrder(db, r.code));
}

export function addGroupOrderItem(
  db: DatabaseSync,
  code: string,
  participantName: string,
  dishId: string,
  quantity = 1
): GroupOrder {
  const group = getGroupOrder(db, code);
  if (group.status !== 'OPEN') {
    throw new CommerceError('GROUP_CLOSED', 'This group order is no longer open.', 409);
  }
  const restRow = db
    .prepare('SELECT is_open, name FROM restaurants WHERE id = ?')
    .get(group.restaurant_id) as { is_open: number; name: string } | undefined;
  if (!restRow || restRow.is_open !== 1) {
    throw new CommerceError('RESTAURANT_CLOSED', `${group.restaurant_name} is currently closed and cannot accept items.`, 409);
  }
  const dishRow = db
    .prepare('SELECT * FROM dishes WHERE UPPER(id) = UPPER(?)')
    .get(dishId.trim()) as DishRow | undefined;
  if (!dishRow || dishRow.restaurant_id !== group.restaurant_id) {
    throw new CommerceError('INVALID_DISH', `Dish ${dishId} does not belong to ${group.restaurant_name}.`, 400);
  }
  const id = `gi_${crypto.randomBytes(6).toString('hex')}`;
  db.prepare(
    'INSERT INTO group_order_items (id, group_code, participant_name, dish_id, quantity, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, group.code, participantName.trim() || 'Friend', dishRow.id, Math.max(1, Math.min(20, quantity)), new Date().toISOString());

  const updated = getGroupOrder(db, group.code);
  eventBus.emitToGroup(group.code, 'group_updated', updated);
  eventBus.emitToUser(group.host_user_id, 'group_updated', updated);
  return updated;
}

export function removeGroupOrderItem(
  db: DatabaseSync,
  code: string,
  itemId: string
): GroupOrder {
  const group = getGroupOrder(db, code);
  if (group.status !== 'OPEN') {
    throw new CommerceError('GROUP_CLOSED', 'This group order is no longer open.', 409);
  }
  const existing = db
    .prepare('SELECT id FROM group_order_items WHERE id = ? AND group_code = ?')
    .get(itemId.trim(), group.code) as { id: string } | undefined;
  if (!existing) {
    throw new CommerceError('ITEM_NOT_FOUND', 'Group order item not found.', 404);
  }
  db.prepare('DELETE FROM group_order_items WHERE id = ? AND group_code = ?').run(existing.id, group.code);
  const updated = getGroupOrder(db, group.code);
  eventBus.emitToGroup(group.code, 'group_updated', updated);
  eventBus.emitToUser(group.host_user_id, 'group_updated', updated);
  return updated;
}

export function cancelGroupOrder(db: DatabaseSync, host: UserProfile, code: string): GroupOrder {
  const group = getGroupOrder(db, code);
  if (group.host_user_id !== host.id) {
    throw new CommerceError('FORBIDDEN', 'Only the group host can cancel this group order.', 403);
  }
  if (group.status !== 'OPEN') {
    throw new CommerceError('GROUP_CLOSED', `Group order ${group.code} is already ${group.status}.`, 409);
  }
  db.prepare("UPDATE group_orders SET status = 'CANCELLED' WHERE code = ?").run(group.code);
  const updated = getGroupOrder(db, group.code);
  eventBus.emitToGroup(group.code, 'group_updated', updated);
  eventBus.emitToUser(group.host_user_id, 'group_updated', updated);
  return updated;
}

export function importGroupOrderIntoHostCart(
  db: DatabaseSync,
  host: UserProfile,
  code: string
): { cart: CartSummary; skipped: Array<{ participant_name: string; dish_name: string; reason: string }> } {
  const group = getGroupOrder(db, code);
  if (group.host_user_id !== host.id) {
    throw new CommerceError('FORBIDDEN', 'Only the group host can import this group order into their cart.', 403);
  }
  if (group.status !== 'OPEN') {
    throw new CommerceError('GROUP_CLOSED', `Group order ${group.code} is already ${group.status}.`, 409);
  }
  if (group.items.length === 0) {
    throw new CommerceError('GROUP_EMPTY', 'No items in this group order yet.', 400);
  }

  const skipped: Array<{ participant_name: string; dish_name: string; reason: string }> = [];
  let addedCount = 0;
  clearCart(db, host);
  for (const item of group.items) {
    try {
      addToCart(db, host, item.dish_id, item.quantity, {
        replace_restaurant: true,
        added_by: item.participant_name,
      });
      addedCount++;
    } catch (err) {
      skipped.push({
        participant_name: item.participant_name,
        dish_name: item.dish_name,
        reason: err instanceof Error ? err.message : 'Blocked by safety rules',
      });
    }
  }
  if (addedCount === 0) {
    throw new CommerceError(
      'ALL_ITEMS_BLOCKED',
      `All ${group.items.length} item(s) were blocked by your diet/allergen guardrails or restaurant status.`,
      422,
      { skipped }
    );
  }
  db.prepare("UPDATE group_orders SET status = 'CHECKED_OUT' WHERE code = ?").run(group.code);
  const updatedGroup = getGroupOrder(db, group.code);
  eventBus.emitToGroup(group.code, 'group_updated', updatedGroup);
  eventBus.emitToUser(group.host_user_id, 'group_updated', updatedGroup);
  return { cart: viewCart(db, host), skipped };
}
