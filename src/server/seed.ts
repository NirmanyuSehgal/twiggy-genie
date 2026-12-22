import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { getDb } from './db.js';
import { config } from './env.js';

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export function seedDatabase(db: DatabaseSync, datasetDir: string = config.datasetDir): {
  restaurants: number;
  dishes: number;
  seeded: boolean;
} {
  const existingR = db.prepare('SELECT COUNT(*) as count FROM restaurants').get() as { count: number };
  const existingD = db.prepare('SELECT COUNT(*) as count FROM dishes').get() as { count: number };

  if (existingR.count >= 120 && existingD.count >= 3000) {
    return { restaurants: existingR.count, dishes: existingD.count, seeded: false };
  }

  const restaurantsPath = path.join(datasetDir, 'restaurants.json');
  const dishesPath = path.join(datasetDir, 'dishes.json');

  const restaurants = JSON.parse(fs.readFileSync(restaurantsPath, 'utf8')) as RawRestaurant[];
  const dishes = JSON.parse(fs.readFileSync(dishesPath, 'utf8')) as RawDish[];

  const upsertRestaurant = db.prepare(`
    INSERT INTO restaurants (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      city = excluded.city,
      cuisine = excluded.cuisine,
      description = excluded.description,
      lat = excluded.lat,
      lng = excluded.lng,
      rating = excluded.rating,
      open_hours = excluded.open_hours,
      is_open = excluded.is_open,
      price_band = excluded.price_band
  `);

  const upsertDish = db.prepare(`
    INSERT INTO dishes (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens_json, price, prep_minutes, rating)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      restaurant_id = excluded.restaurant_id,
      name = excluded.name,
      veg_type = excluded.veg_type,
      jain_friendly = excluded.jain_friendly,
      spice_level = excluded.spice_level,
      allergens_json = excluded.allergens_json,
      price = excluded.price,
      prep_minutes = excluded.prep_minutes,
      rating = excluded.rating
  `);

  db.exec('BEGIN TRANSACTION');
  try {
    for (const r of restaurants) {
      upsertRestaurant.run(
        r.id,
        r.name,
        r.city,
        r.cuisine,
        r.description,
        r.lat,
        r.lng,
        r.rating,
        r.open_hours,
        r.is_open ? 1 : 0,
        r.price_band
      );
    }
    for (const d of dishes) {
      upsertDish.run(
        d.id,
        d.restaurant_id,
        d.name,
        d.veg_type,
        d.jain_friendly ? 1 : 0,
        d.spice_level,
        JSON.stringify(d.allergens || []),
        d.price,
        d.prep_minutes,
        d.rating
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return { restaurants: restaurants.length, dishes: dishes.length, seeded: true };
}

// Allow running directly via `npm run seed` or compiled JS
const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('seed.ts') || process.argv[1].endsWith('seed.js'));
if (isDirectRun) {
  const db = getDb();
  const result = seedDatabase(db);
  console.log('Seed complete:', result);
}
