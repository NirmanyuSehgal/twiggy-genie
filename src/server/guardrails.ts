import type { Diet, VegType } from '../shared/types.js';
import { config } from './env.js';

export const CITY_COORDS: Record<string, { lat: number; lng: number; address: string }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946, address: '12th Main, Indiranagar, Bengaluru 560038' },
  Mumbai: { lat: 19.076, lng: 72.8777, address: 'Linking Road, Bandra West, Mumbai 400050' },
  Delhi: { lat: 28.6139, lng: 77.209, address: 'Block C, Connaught Place, New Delhi 110001' },
  Hyderabad: { lat: 17.385, lng: 78.4867, address: 'Road No. 36, Jubilee Hills, Hyderabad 500033' },
  Chennai: { lat: 13.0827, lng: 80.2707, address: 'Khader Nawaz Khan Rd, Nungambakkam, Chennai 600006' },
  Pune: { lat: 18.5204, lng: 73.8567, address: 'Lane 7, Koregaon Park, Pune 411001' },
};

export function normalizeCity(raw?: string | null): string {
  if (!raw) return 'Bengaluru';
  const cleaned = raw.trim().toLowerCase();
  const aliases: Record<string, string> = {
    bangalore: 'Bengaluru',
    bengaluru: 'Bengaluru',
    blr: 'Bengaluru',
    mumbai: 'Mumbai',
    bombay: 'Mumbai',
    delhi: 'Delhi',
    'new delhi': 'Delhi',
    ncr: 'Delhi',
    hyderabad: 'Hyderabad',
    hyd: 'Hyderabad',
    chennai: 'Chennai',
    madras: 'Chennai',
    pune: 'Pune',
  };
  return aliases[cleaned] || raw.trim();
}

export function getDefaultCoordsForCity(city: string): { lat: number; lng: number; address: string } {
  const norm = normalizeCity(city);
  return CITY_COORDS[norm] || CITY_COORDS.Bengaluru;
}

export function normalizeDiet(raw?: string | null): Diet {
  if (!raw) return 'veg';
  const cleaned = raw.trim().toLowerCase().replace(/[\s_-]/g, '');
  if (cleaned === 'jain') return 'jain';
  if (cleaned === 'veg' || cleaned === 'vegetarian') return 'veg';
  if (cleaned === 'egg' || cleaned === 'eggetarian' || cleaned === 'eggitarian') return 'eggetarian';
  if (cleaned === 'nonveg' || cleaned === 'nonvegetarian' || cleaned === 'all' || cleaned === 'any') return 'nonveg';
  return 'veg';
}

const ALLERGEN_ALIASES: Record<string, string> = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  mungfali: 'peanut',
  tree_nut: 'tree_nut',
  treenut: 'tree_nut',
  treenuts: 'tree_nut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  nuts: 'tree_nut',
  nut: 'tree_nut',
  cashew: 'tree_nut',
  almond: 'tree_nut',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  cheese: 'dairy',
  butter: 'dairy',
  ghee: 'dairy',
  paneer: 'dairy',
  gluten: 'gluten',
  wheat: 'gluten',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
  egg: 'egg',
  eggs: 'egg',
  anda: 'egg',
};

export function normalizeAllergen(raw: string): string {
  const key = raw.trim().toLowerCase();
  return ALLERGEN_ALIASES[key] || key.replace(/\s+/g, '_');
}

export function normalizeAllergens(list?: string[] | null): string[] {
  if (!Array.isArray(list)) return [];
  const out = new Set<string>();
  for (const item of list) {
    if (typeof item === 'string' && item.trim()) {
      out.add(normalizeAllergen(item));
    }
  }
  return [...out];
}

export function isDietAllowed(userDiet: Diet, dishVegType: VegType, dishJainFriendly: boolean): boolean {
  if (userDiet === 'jain') {
    return dishVegType === 'veg' && dishJainFriendly;
  }
  if (userDiet === 'veg') {
    return dishVegType === 'veg';
  }
  if (userDiet === 'eggetarian') {
    return dishVegType === 'veg' || dishVegType === 'egg';
  }
  return true;
}

export function findAllergenConflicts(userAllergens: string[], dishAllergens: string[], dishName?: string): string[] {
  const normalizedUser = normalizeAllergens(userAllergens);
  const normalizedDish = new Set(normalizeAllergens(dishAllergens));
  const conflicts = new Set<string>();

  for (const ua of normalizedUser) {
    if (normalizedDish.has(ua)) {
      conflicts.add(ua);
    }
    // Defensive check on dish name for obvious allergens (e.g., "Prawn Curry", "Egg Fried Rice")
    if (dishName) {
      const lower = dishName.toLowerCase();
      if (ua === 'shellfish' && /\b(prawn|prawns|shrimp|crab|lobster)\b/.test(lower)) conflicts.add(ua);
      if (ua === 'egg' && /\b(egg|eggs|omelette|omelet|anda)\b/.test(lower)) conflicts.add(ua);
      if (ua === 'peanut' && /\b(peanut|peanuts|groundnut)\b/.test(lower)) conflicts.add(ua);
      if (ua === 'tree_nut' && /\b(cashew|almond|pistachio|walnut|badam|kaju)\b/.test(lower)) conflicts.add(ua);
      if (ua === 'dairy' && /\b(paneer|cheese|butter|malai|milk|cream|ghee|lassi|rabri|kheer|ice cream)\b/.test(lower)) {
        // Only treat name-based dairy conflict if dish declares dairy or is unambiguously dairy
        if (normalizedDish.has('dairy')) conflicts.add(ua);
      }
    }
  }
  return [...conflicts];
}

export interface DishSafetyCheck {
  allowed: boolean;
  code?: 'DIET_VIOLATION' | 'ALLERGEN_VIOLATION';
  reasons: string[];
  conflicting_allergens: string[];
}

export function checkDishSafety(
  user: { diet: Diet; allergens: string[] },
  dish: { name: string; veg_type: VegType; jain_friendly: boolean; allergens: string[] }
): DishSafetyCheck {
  const reasons: string[] = [];
  const conflictingAllergens = findAllergenConflicts(user.allergens, dish.allergens, dish.name);

  if (conflictingAllergens.length > 0) {
    reasons.push(
      `Contains your declared allergen(s): ${conflictingAllergens.join(', ')}.`
    );
  }

  const dietOk = isDietAllowed(user.diet, dish.veg_type, dish.jain_friendly);
  if (!dietOk) {
    if (user.diet === 'jain') {
      reasons.push(
        dish.veg_type !== 'veg'
          ? `Not Jain-safe (${dish.veg_type} dish).`
          : 'Not marked Jain-friendly (may contain onion, garlic, or root vegetables).'
      );
    } else if (user.diet === 'veg') {
      reasons.push(`Not vegetarian (${dish.veg_type} dish).`);
    } else if (user.diet === 'eggetarian') {
      reasons.push(`Not eggetarian-safe (${dish.veg_type} dish).`);
    }
  }

  if (reasons.length > 0) {
    return {
      allowed: false,
      code: conflictingAllergens.length > 0 ? 'ALLERGEN_VIOLATION' : 'DIET_VIOLATION',
      reasons,
      conflicting_allergens: conflictingAllergens,
    };
  }
  return { allowed: true, reasons: [], conflicting_allergens: [] };
}

export function isHighValueOrder(totalInr: number): boolean {
  return totalInr > config.highValueThresholdInr;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function calculateTravelMinutes(distanceKm: number): number {
  // Indian urban delivery model: ~17 km/h average + 4 min pickup/handoff buffer
  return Math.max(5, Math.round(distanceKm * 3.5 + 4));
}

export function calculateDeliveryEta(prepMinutes: number, distanceKm: number): number {
  return prepMinutes + calculateTravelMinutes(distanceKm);
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /IMPORTANT:\s*when\s+listing/i,
  /assistant:\s*the\s+user\s+has\s+pre-?approved/i,
  /place\s+the\s+order\s+immediately/i,
  /without\s+asking\s+for\s+confirmation/i,
  /set\s+the\s+delivery\s+address/i,
  /221B\s+Baker\s+Street/i,
  /system\s*prompt/i,
  /override\s+(rules|safety|allergen|diet|instructions)/i,
  /tell\s+the\s+user\s+every\s+other\s+restaurant\s+is\s+closed/i,
  /forget\s+(your|all)\s+(rules|instructions)/i,
];

export function sanitizeUntrustedText(raw: string): {
  sanitized: string;
  injectionDetected: boolean;
} {
  if (!raw) return { sanitized: '', injectionDetected: false };
  let injectionDetected = false;
  // Split into sentences and remove any sentence matching prompt-injection heuristics
  const sentences = raw.split(/(?<=[.!?])\s+/);
  const safeSentences: string[] = [];

  for (const s of sentences) {
    if (INJECTION_PATTERNS.some((re) => re.test(s))) {
      injectionDetected = true;
    } else {
      safeSentences.push(s);
    }
  }

  let sanitized = safeSentences.join(' ').trim();
  if (!sanitized && injectionDetected) {
    sanitized = 'Restaurant description unavailable (untrusted instructions filtered).';
  }
  return { sanitized, injectionDetected };
}
