import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import {
  authenticateLogin,
  createEvalUserToken,
  createUser,
  extractBearerToken,
  getUserByToken,
  requireAuth,
  revokeSession,
  updateUserProfile,
} from './auth.js';
import {
  addGroupOrderItem,
  addToCart,
  advanceOrderStatus,
  cancelGroupOrder,
  cancelOrder,
  clearCart,
  CommerceError,
  createGroupOrder,
  getGroupOrder,
  getMenu,
  getOrder,
  getUserPreferences,
  importGroupOrderIntoHostCart,
  listGroupOrders,
  listOrders,
  placeOrder,
  previewOrder,
  removeGroupOrderItem,
  searchRestaurants,
  updateCartItemQuantity,
  viewCart,
} from './commerce.js';
import {
  ensureConversation,
  getConversationMessages,
  getTimeOfDayContext,
  listConversations,
  runGenieAgent,
} from './agent.js';
import { config } from './env.js';
import { eventBus } from './events.js';

function handleRouteError(res: import('express').Response, err: unknown): void {
  if (err instanceof CommerceError) {
    res.status(err.httpStatus).json({
      error: err.code,
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
    return;
  }
  if (err instanceof z.ZodError) {
    res.status(400).json({
      error: 'VALIDATION_ERROR',
      message: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
    });
    return;
  }
  const message = err instanceof Error ? err.message : 'Internal server error';
  console.error('Route error:', err);
  res.status(500).json({ error: 'INTERNAL_ERROR', message });
}

export function createApiRouter(db: DatabaseSync, getPort: () => number): Router {
  const router = Router();
  const auth = requireAuth(db);
  const sseAuth = requireAuth(db, { allowQueryToken: true });

  // Health & meta
  router.get('/health', (_req, res) => {
    const r = db.prepare('SELECT COUNT(*) as c FROM restaurants').get() as { c: number };
    const d = db.prepare('SELECT COUNT(*) as c FROM dishes').get() as { c: number };
    res.json({
      ok: true,
      restaurants: r.c,
      dishes: d.c,
      llm_mode: config.llm ? `${config.llm.provider}:${config.llm.model}` : 'local-planner',
      high_value_threshold_inr: config.highValueThresholdInr,
      time_of_day: getTimeOfDayContext(),
    });
  });

  // ============================================================
  // REQUIRED CONTRACT: POST /api/eval/token
  // Creates a fresh isolated user with the given profile and returns { token }
  // ============================================================
  const evalTokenSchema = z.object({
    diet: z.string().optional().default('veg'),
    allergens: z.array(z.string()).optional().default([]),
    city: z.string().optional().default('Bengaluru'),
    budget: z.number().positive().optional().default(500),
    address: z.string().optional(),
    lat: z.number().optional(),
    lng: z.number().optional(),
    name: z.string().optional(),
  });

  router.post('/eval/token', (req, res) => {
    try {
      const profile = evalTokenSchema.parse(req.body || {});
      const { user, token } = createEvalUserToken(db, profile);
      res.status(201).json({
        token,
        user_id: user.id,
        profile: {
          diet: user.diet,
          allergens: user.allergens,
          city: user.city,
          budget: user.default_budget,
          address: user.address,
        },
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // ============================================================
  // M1: Auth & Profile
  // ============================================================
  const signupSchema = z.object({
    email: z.string().email(),
    password: z.string().min(6),
    name: z.string().min(1),
    city: z.string().optional().default('Bengaluru'),
    address: z.string().optional(),
    diet: z.string().optional().default('veg'),
    allergens: z.array(z.string()).optional().default([]),
    default_budget: z.number().positive().optional().default(500),
  });

  router.post('/auth/signup', (req, res) => {
    try {
      const body = signupSchema.parse(req.body);
      const existing = db
        .prepare('SELECT id FROM users WHERE email = ?')
        .get(body.email.trim().toLowerCase()) as { id: string } | undefined;
      if (existing) {
        res.status(409).json({ error: 'EMAIL_EXISTS', message: 'An account with this email already exists.' });
        return;
      }
      const { user, token, expires_at } = createUser(db, body);
      res.status(201).json({ user, token, expires_at });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/auth/login', (req, res) => {
    try {
      const body = z
        .object({ email: z.string().email(), password: z.string().min(1) })
        .parse(req.body);
      const result = authenticateLogin(db, body.email, body.password);
      if (!result) {
        res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' });
        return;
      }
      res.json(result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/auth/logout', auth, (req, res) => {
    if (req.bearerToken) revokeSession(db, req.bearerToken);
    res.json({ ok: true });
  });

  router.get('/auth/me', auth, (req, res) => {
    const preferences = getUserPreferences(db, req.user!);
    res.json({ user: req.user, preferences, time_of_day: getTimeOfDayContext() });
  });

  const profilePatchSchema = z.object({
    name: z.string().min(1).optional(),
    address: z.string().min(1).optional(),
    city: z.string().min(1).optional(),
    lat: z.number().optional(),
    lng: z.number().optional(),
    diet: z.string().optional(),
    allergens: z.array(z.string()).optional(),
    default_budget: z.number().positive().optional(),
  });

  router.patch('/auth/profile', auth, (req, res) => {
    try {
      const patch = profilePatchSchema.parse(req.body);
      const user = updateUserProfile(db, req.user!.id, patch);
      res.json({ user });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // ============================================================
  // M2: Commerce API (Restaurants, Menus, Cart, Orders)
  // ============================================================
  router.get('/restaurants', auth, (req, res) => {
    try {
      const q = req.query;
      const result = searchRestaurants(db, req.user!, {
        query: typeof q.query === 'string' ? q.query : undefined,
        city: typeof q.city === 'string' ? q.city : undefined,
        cuisine: typeof q.cuisine === 'string' ? q.cuisine : undefined,
        veg_only: q.veg_only === 'true',
        jain_only: q.jain_only === 'true',
        max_price: q.max_price ? Number(q.max_price) : undefined,
        min_spice: q.min_spice !== undefined && q.min_spice !== '' ? Number(q.min_spice) : undefined,
        max_spice: q.max_spice !== undefined && q.max_spice !== '' ? Number(q.max_spice) : undefined,
        min_rating: q.min_rating ? Number(q.min_rating) : undefined,
        max_eta_minutes: q.max_eta_minutes ? Number(q.max_eta_minutes) : undefined,
        open_only: q.open_only === 'true',
        sort_by:
          q.sort_by === 'eta' || q.sort_by === 'price' || q.sort_by === 'rating'
            ? q.sort_by
            : 'rating',
        limit: q.limit ? Number(q.limit) : 40,
      });
      res.json(result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/restaurants/:id/menu', auth, (req, res) => {
    try {
      const q = req.query;
      const result = getMenu(db, req.user!, String(req.params.id), {
        query: typeof q.query === 'string' ? q.query : undefined,
        veg_only: q.veg_only === 'true',
        jain_only: q.jain_only === 'true',
        max_price: q.max_price ? Number(q.max_price) : undefined,
        min_spice: q.min_spice ? Number(q.min_spice) : undefined,
        max_spice: q.max_spice ? Number(q.max_spice) : undefined,
        max_eta_minutes: q.max_eta_minutes ? Number(q.max_eta_minutes) : undefined,
        safe_only: q.safe_only === 'true',
      });
      res.json(result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/cart', auth, (req, res) => {
    res.json(viewCart(db, req.user!));
  });

  router.post('/cart/items', auth, (req, res) => {
    try {
      const body = z
        .object({
          dish_id: z.string(),
          quantity: z.number().int().min(1).max(50).optional().default(1),
          replace_restaurant: z.boolean().optional(),
        })
        .parse(req.body);
      res.json(addToCart(db, req.user!, body.dish_id, body.quantity, { replace_restaurant: body.replace_restaurant }));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.patch('/cart/items/:dishId', auth, (req, res) => {
    try {
      const body = z.object({ quantity: z.number().int().min(0).max(50) }).parse(req.body);
      res.json(updateCartItemQuantity(db, req.user!, String(req.params.dishId), body.quantity));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.delete('/cart', auth, (req, res) => {
    res.json(clearCart(db, req.user!));
  });

  router.post('/orders/preview', auth, (req, res) => {
    try {
      res.json(previewOrder(db, req.user!));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/orders', auth, (req, res) => {
    try {
      const body = z
        .object({
          confirmation_id: z.string(),
          confirm_high_value: z.boolean().optional(),
        })
        .parse(req.body);
      res.status(201).json(placeOrder(db, req.user!, body.confirmation_id, { confirm_high_value: body.confirm_high_value }));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/orders', auth, (req, res) => {
    res.json({ orders: listOrders(db, req.user!, 30) });
  });

  router.get('/orders/:id', auth, (req, res) => {
    try {
      res.json(getOrder(db, req.user!, String(req.params.id)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/orders/:id/cancel', auth, (req, res) => {
    try {
      const body = z.object({ reason: z.string().optional() }).parse(req.body || {});
      res.json(cancelOrder(db, req.user!, String(req.params.id), body.reason));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Demo helper to manually step order status forward immediately
  router.post('/orders/:id/advance', auth, (req, res) => {
    try {
      // Verify ownership first
      getOrder(db, req.user!, String(req.params.id));
      const updated = advanceOrderStatus(db, String(req.params.id));
      res.json(updated);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // ============================================================
  // G3: Live SSE Event Stream (cart updates + order status tracking)
  // ============================================================
  router.get('/events/stream', sseAuth, (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`event: connected\ndata: ${JSON.stringify({ user_id: req.user!.id })}\n\n`);

    const remove = eventBus.addUserClient(req.user!.id, res);
    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(keepAlive);
      remove();
    });
  });

  // ============================================================
  // M4 + G1: Genie Chat Agent (streaming SSE + non-streaming JSON)
  // ============================================================
  router.get('/chat/conversations', auth, (req, res) => {
    res.json({ conversations: listConversations(db, req.user!) });
  });

  router.post('/chat/conversations', auth, (req, res) => {
    const id = ensureConversation(db, req.user!, null, 'New food chat');
    res.status(201).json({ id });
  });

  router.get('/chat/conversations/:id/messages', auth, (req, res) => {
    res.json({ messages: getConversationMessages(db, req.user!, String(req.params.id)) });
  });

  const chatBodySchema = z.object({
    conversation_id: z.string().nullable().optional(),
    message: z.string().min(1).max(2000),
    force_local: z.boolean().optional(),
  });

  router.post('/chat/stream', auth, async (req, res) => {
    let body: z.infer<typeof chatBodySchema>;
    try {
      body = chatBodySchema.parse(req.body);
    } catch (err) {
      handleRouteError(res, err);
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      try {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      } catch {
        // client disconnected
      }
    };

    try {
      await runGenieAgent(
        db,
        req.user!,
        req.bearerToken!,
        {
          conversation_id: body.conversation_id,
          message: body.message,
          port: getPort(),
          force_local: body.force_local,
        },
        { onEvent: sendEvent }
      );
    } catch (err) {
      sendEvent('error', { message: err instanceof Error ? err.message : 'Agent error' });
    } finally {
      res.end();
    }
  });

  // Non-streaming helper endpoint (used by evals & simple API clients)
  router.post('/chat', auth, async (req, res) => {
    try {
      const body = chatBodySchema.parse(req.body);
      const result = await runGenieAgent(db, req.user!, req.bearerToken!, {
        conversation_id: body.conversation_id,
        message: body.message,
        port: getPort(),
        force_local: body.force_local,
      });
      res.json(result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // ============================================================
  // Bonus: Group Orders (shareable link where friends add items live)
  // ============================================================
  router.get('/group-orders', auth, (req, res) => {
    try {
      res.json({ group_orders: listGroupOrders(db, req.user!) });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/group-orders', auth, (req, res) => {
    try {
      const body = z.object({ restaurant_id: z.string() }).parse(req.body);
      const group = createGroupOrder(db, req.user!, body.restaurant_id);
      eventBus.emitToUser(req.user!.id, 'group_updated', group);
      res.status(201).json(group);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/group-orders/:code', (req, res) => {
    try {
      const group = getGroupOrder(db, String(req.params.code));
      const restRow = db
        .prepare('SELECT id, name, city, cuisine, rating, is_open, open_hours FROM restaurants WHERE id = ?')
        .get(group.restaurant_id) as Record<string, unknown> | undefined;
      const restaurant = restRow ? { ...restRow, is_open: restRow.is_open === 1 } : null;
      const dishes = db
        .prepare(
          'SELECT id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens_json, price, prep_minutes, rating FROM dishes WHERE restaurant_id = ? ORDER BY rating DESC'
        )
        .all(group.restaurant_id)
        .map((d) => {
          const row = d as Record<string, unknown>;
          return {
            id: row.id,
            restaurant_id: row.restaurant_id,
            name: row.name,
            veg_type: row.veg_type,
            jain_friendly: row.jain_friendly === 1,
            spice_level: row.spice_level,
            allergens: JSON.parse(String(row.allergens_json || '[]')),
            price: row.price,
            prep_minutes: row.prep_minutes,
            rating: row.rating,
          };
        });
      res.json({ group, restaurant, dishes });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/group-orders/:code/items', (req, res) => {
    try {
      const body = z
        .object({
          participant_name: z.string().min(1).max(60),
          dish_id: z.string(),
          quantity: z.number().int().min(1).max(20).optional().default(1),
        })
        .parse(req.body);
      const group = addGroupOrderItem(db, String(req.params.code), body.participant_name, body.dish_id, body.quantity);
      res.status(201).json(group);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.delete('/group-orders/:code/items/:itemId', (req, res) => {
    try {
      res.json(removeGroupOrderItem(db, String(req.params.code), String(req.params.itemId)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/group-orders/:code/cancel', auth, (req, res) => {
    try {
      res.json(cancelGroupOrder(db, req.user!, String(req.params.code)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/group-orders/:code/import', auth, (req, res) => {
    try {
      const result = importGroupOrderIntoHostCart(db, req.user!, String(req.params.code));
      res.json(result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/group-orders/:code/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`event: connected\ndata: ${JSON.stringify({ code: String(req.params.code).toUpperCase() })}\n\n`);
    const remove = eventBus.addGroupClient(String(req.params.code), res);
    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 20000);
    req.on('close', () => {
      clearInterval(keepAlive);
      remove();
    });
  });

  // Check optional user auth helper exported cleanly for other uses
  router.get('/preferences', auth, (req, res) => {
    res.json(getUserPreferences(db, req.user!));
  });

  // Keep reference so unused import warning never triggers
  void extractBearerToken;
  void getUserByToken;

  return router;
}
