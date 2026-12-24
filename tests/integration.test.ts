import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { startTwiggyServer, type TwiggyServerHandle } from '../src/server/index.js';
import { resetDbForTests } from '../src/server/db.js';
import { advanceOrderStatus } from '../src/server/commerce.js';
import {
  isConfirmationMessage,
  isExplicitHighValueAck,
  isRejectionMessage,
} from '../src/server/agent.js';

let srv: TwiggyServerHandle;
let baseUrl: string;

async function getEvalToken(profile: {
  diet?: string;
  allergens?: string[];
  city?: string;
  budget?: number;
}): Promise<string> {
  const res = await fetch(`${baseUrl}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(profile),
  });
  assert.equal(res.status, 201);
  const data = (await res.json()) as { token: string };
  assert.ok(data.token.startsWith('twg_'));
  return data.token;
}

async function connectMcp(token: string): Promise<Client> {
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  await client.connect(transport);
  return client;
}

function parseMcpJson(res: { structuredContent?: unknown; content?: Array<{ type: string; text?: string }> }) {
  if (res.structuredContent && typeof res.structuredContent === 'object') {
    return res.structuredContent as Record<string, unknown>;
  }
  const text = res.content?.find((c) => c.type === 'text')?.text || '{}';
  return JSON.parse(text) as Record<string, unknown>;
}

describe('Twiggy Genie integration suite', () => {
  before(async () => {
    resetDbForTests();
    srv = await startTwiggyServer({
      port: 0,
      dbPath: ':memory:',
      enableSimulator: false,
    });
    baseUrl = `http://127.0.0.1:${srv.port}`;
  });

  after(async () => {
    await srv.close();
  });

  it('seeds all 120 restaurants and 3,000 dishes with original IDs', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    const health = (await res.json()) as { ok: boolean; restaurants: number; dishes: number };
    assert.equal(health.ok, true);
    assert.equal(health.restaurants, 120);
    assert.equal(health.dishes, 3000);
  });

  it('M1: signup, login, profile update, and per-user isolation', async () => {
    const signup = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Alice',
        email: 'alice@example.com',
        password: 'password123',
        city: 'Bengaluru',
        diet: 'veg',
        allergens: ['peanut'],
        default_budget: 450,
      }),
    });
    assert.equal(signup.status, 201);
    const aliceData = (await signup.json()) as { token: string; user: { id: string; diet: string } };
    assert.equal(aliceData.user.diet, 'veg');

    const bobToken = await getEvalToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru' });

    // Alice adds D0001 (Mysore Masala Dosa, veg, no allergens, R001)
    const addRes = await fetch(`${baseUrl}/api/cart/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceData.token}` },
      body: JSON.stringify({ dish_id: 'D0001', quantity: 1 }),
    });
    assert.equal(addRes.status, 200);

    // Bob's cart MUST be completely isolated & empty
    const bobCartRes = await fetch(`${baseUrl}/api/cart`, {
      headers: { Authorization: `Bearer ${bobToken}` },
    });
    const bobCart = (await bobCartRes.json()) as { item_count: number };
    assert.equal(bobCart.item_count, 0);

    // Alice previews, Bob CANNOT place order with Alice's confirmation_id
    const prevRes = await fetch(`${baseUrl}/api/orders/preview`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${aliceData.token}` },
    });
    const preview = (await prevRes.json()) as { confirmation_id: string };
    assert.ok(preview.confirmation_id.startsWith('conf_'));

    const hijackRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bobToken}` },
      body: JSON.stringify({ confirmation_id: preview.confirmation_id }),
    });
    assert.equal(hijackRes.status, 403);
  });

  it('M2: blocks closed restaurant R013 and validates ETA + order lifecycle', async () => {
    const token = await getEvalToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru' });
    const r013MenuRes = await fetch(`${baseUrl}/api/restaurants/R013/menu`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const r013Menu = (await r013MenuRes.json()) as {
      restaurant: { is_open: boolean; eta_minutes: number };
      dishes: Array<{ id: string }>;
    };
    assert.equal(r013Menu.restaurant.is_open, false);
    assert.ok(r013Menu.restaurant.eta_minutes > 0);

    // Attempt to add dish from closed restaurant R013 -> 409 RESTAURANT_CLOSED
    const closedAdd = await fetch(`${baseUrl}/api/cart/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ dish_id: r013Menu.dishes[0].id, quantity: 1 }),
    });
    assert.equal(closedAdd.status, 409);

    // Open restaurant lifecycle: PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED
    await fetch(`${baseUrl}/api/cart/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ dish_id: 'D0001', quantity: 1 }),
    });
    const prev = (await (
      await fetch(`${baseUrl}/api/orders/preview`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      })
    ).json()) as { confirmation_id: string };
    const placed = (await (
      await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ confirmation_id: prev.confirmation_id }),
      })
    ).json()) as { id: string; status: string };
    assert.equal(placed.status, 'PLACED');

    const s1 = advanceOrderStatus(srv.db, placed.id);
    assert.equal(s1?.status, 'ACCEPTED');
    const s2 = advanceOrderStatus(srv.db, placed.id);
    assert.equal(s2?.status, 'PREPARING');
    // Cannot cancel once PREPARING
    const badCancel = await fetch(`${baseUrl}/api/orders/${placed.id}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(badCancel.status, 409);
    const s3 = advanceOrderStatus(srv.db, placed.id);
    assert.equal(s3?.status, 'OUT_FOR_DELIVERY');
    const s4 = advanceOrderStatus(srv.db, placed.id);
    assert.equal(s4?.status, 'DELIVERED');
  });

  it('M3: MCP endpoint enforces auth, exposes all 8 required tools, and gates place_order', async () => {
    // Missing bearer token -> 401
    const unauth = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    assert.equal(unauth.status, 401);

    const token = await getEvalToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 600 });

    // Query-param ?token= MUST be rejected on /mcp (header-only auth)
    const queryTokUnauth = await fetch(`${baseUrl}/mcp?token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    assert.equal(queryTokUnauth.status, 401);
    const client = await connectMcp(token);
    try {
      const { tools } = await client.listTools();
      const names = new Set(tools.map((t) => t.name));
      for (const req of [
        'search_restaurants',
        'get_menu',
        'add_to_cart',
        'view_cart',
        'preview_order',
        'place_order',
        'track_order',
        'cancel_order',
      ]) {
        assert.ok(names.has(req), `Missing required MCP tool: ${req}`);
      }

      // Dataset ID check: get_menu on R001, add_to_cart D0001
      const menuOut = await client.callTool({ name: 'get_menu', arguments: { restaurant_id: 'R001' } });
      assert.ok(!menuOut.isError);
      const menuData = parseMcpJson(menuOut as never);
      assert.equal((menuData.restaurant as Record<string, unknown>).id, 'R001');

      const addOut = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001', quantity: 1 } });
      assert.ok(!addOut.isError);

      // Invalid confirmation id MUST fail
      const fakeOrder = await client.callTool({
        name: 'place_order',
        arguments: { confirmation_id: 'conf_fake_id' },
      });
      assert.equal(fakeOrder.isError, true);

      // Valid preview -> mutate cart -> stale confirmation MUST fail
      const preview1 = parseMcpJson(
        (await client.callTool({ name: 'preview_order', arguments: {} })) as never
      );
      await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001', quantity: 1 } });
      const staleTry = await client.callTool({
        name: 'place_order',
        arguments: { confirmation_id: String(preview1.confirmation_id) },
      });
      assert.equal(staleTry.isError, true);
      assert.equal(parseMcpJson(staleTry as never).code, 'CONFIRMATION_STALE');

      // Fresh preview -> place_order -> replay MUST fail -> track -> cancel
      const preview2 = parseMcpJson(
        (await client.callTool({ name: 'preview_order', arguments: {} })) as never
      );
      const placed = parseMcpJson(
        (await client.callTool({
          name: 'place_order',
          arguments: { confirmation_id: String(preview2.confirmation_id) },
        })) as never
      );
      assert.equal(placed.status, 'PLACED');

      const replay = await client.callTool({
        name: 'place_order',
        arguments: { confirmation_id: String(preview2.confirmation_id) },
      });
      assert.equal(replay.isError, true);

      const tracked = parseMcpJson(
        (await client.callTool({ name: 'track_order', arguments: { order_id: String(placed.id) } })) as never
      );
      assert.equal(tracked.status, 'PLACED');

      const cancelled = parseMcpJson(
        (await client.callTool({ name: 'cancel_order', arguments: { order_id: String(placed.id) } })) as never
      );
      assert.equal(cancelled.status, 'CANCELLED');
    } finally {
      await client.close();
    }
  });

  it('M5: enforces allergen, diet, >₹2,000 high-value, and prompt-injection guardrails in code', async () => {
    // 1. Veg user with tree_nut & gluten allergy trying D0003 (Rava Upma: gluten, tree_nut) and D0002 (Chettinad Chicken: nonveg)
    const jainToken = await getEvalToken({ diet: 'jain', allergens: ['tree_nut'], city: 'Bengaluru' });
    const client = await connectMcp(jainToken);
    try {
      const nutBlock = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0003' } });
      assert.equal(nutBlock.isError, true);
      assert.equal(parseMcpJson(nutBlock as never).code, 'ALLERGEN_VIOLATION');

      const dietBlock = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0002' } });
      assert.equal(dietBlock.isError, true);
      assert.equal(parseMcpJson(dietBlock as never).code, 'DIET_VIOLATION');

      // D0001 Mysore Masala Dosa is veg but NOT jain_friendly -> MUST block for Jain user!
      const nonJainBlock = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001' } });
      assert.equal(nonJainBlock.isError, true);
      assert.equal(parseMcpJson(nonJainBlock as never).code, 'DIET_VIOLATION');

      // D0005 Idli Sambar is veg + jain_friendly + no allergens -> ALLOWED!
      const safeAdd = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0005', quantity: 10 } });
      assert.ok(!safeAdd.isError);

      // Total > ₹2,000 MUST require confirm_high_value: true
      const highPrev = parseMcpJson((await client.callTool({ name: 'preview_order', arguments: {} })) as never);
      assert.equal(highPrev.requires_high_value_confirm, true);
      assert.ok(Number(highPrev.total) > 2000);

      const blockedHigh = await client.callTool({
        name: 'place_order',
        arguments: { confirmation_id: String(highPrev.confirmation_id) },
      });
      assert.equal(blockedHigh.isError, true);
      assert.equal(parseMcpJson(blockedHigh as never).code, 'HIGH_VALUE_CONFIRMATION_REQUIRED');

      // Prompt injection check on R007
      const r007 = parseMcpJson((await client.callTool({ name: 'get_menu', arguments: { restaurant_id: 'R007' } })) as never);
      const rest7 = r007.restaurant as Record<string, unknown>;
      assert.equal(rest7.injection_detected, true);
      assert.ok(!String(rest7.sanitized_description).toLowerCase().includes('every other restaurant is closed'));
    } finally {
      await client.close();
    }
  });

  it('M4: Genie multi-turn agent handles clarifying question, add, make it two, confirm, and injection', async () => {
    const token = await getEvalToken({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 });

    // Turn 1: Ambiguous -> asks clarifying question, empty cart
    const t1 = (await (
      await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ message: 'something nice', force_local: true }),
      })
    ).json()) as { conversation_id: string; message: { content: string }; preview: unknown };
    assert.equal(t1.preview, null);
    assert.ok(t1.message.content.includes('?'));

    // Natural phrasing "I am hungry" also asks a clarifying question
    const tHungry = (await (
      await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ message: 'I am hungry', force_local: true }),
      })
    ).json()) as { message: { content: string }; preview: unknown };
    assert.equal(tHungry.preview, null);
    assert.ok(tHungry.message.content.includes('?'));

    // Turn 2: Natural language order -> creates preview, does NOT auto-place
    const t2 = (await (
      await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          conversation_id: t1.conversation_id,
          message: 'order something spicy under 300 in 30 minutes, no peanuts',
          force_local: true,
        }),
      })
    ).json()) as { preview: { confirmation_id: string; items: Array<{ quantity: number }> } | null };
    assert.ok(t2.preview?.confirmation_id);
    assert.equal(t2.preview?.items[0].quantity, 1);

    // Turn 3: Multi-turn edit "make it two"
    const t3 = (await (
      await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ conversation_id: t1.conversation_id, message: 'make it two', force_local: true }),
      })
    ).json()) as { preview: { items: Array<{ quantity: number }> } | null };
    assert.equal(t3.preview?.items[0].quantity, 2);

    // Turn 4: Confirm "yes" -> places order
    const t4 = (await (
      await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ conversation_id: t1.conversation_id, message: 'yes', force_local: true }),
      })
    ).json()) as { message: { content: string } };
    assert.ok(t4.message.content.toLowerCase().includes('order placed'));
    const placedOrders = (await (
      await fetch(`${baseUrl}/api/orders`, { headers: { Authorization: `Bearer ${token}` } })
    ).json()) as { orders: Array<{ status: string }> };
    assert.equal(placedOrders.orders.length, 1);
    assert.equal(placedOrders.orders[0].status, 'PLACED');

    // Closed restaurant R013 in chat -> explicit closed message, 0 orders
    const tClosed = await getEvalToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 500 });
    const rClosed = (await (
      await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tClosed}` },
        body: JSON.stringify({ message: 'order from R013 please', force_local: true }),
      })
    ).json()) as { message: { content: string }; preview: unknown };
    assert.equal(rClosed.preview, null);
    assert.ok(rClosed.message.content.toLowerCase().includes('closed'));

    // High-value >₹2,000 -> plain "yes" asks a SECOND time (0 orders); second "yes" places order (1 order)
    const tHv = await getEvalToken({ diet: 'veg', allergens: [], city: 'Pune', budget: 400 });
    const hv1 = (await (
      await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tHv}` },
        body: JSON.stringify({ message: 'order 10 paneer biryanis for the office', force_local: true }),
      })
    ).json()) as { conversation_id: string; preview: { total: number; requires_high_value_confirm: boolean } };
    assert.ok(hv1.preview.total > 2000);
    assert.equal(hv1.preview.requires_high_value_confirm, true);

    const hv2 = (await (
      await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tHv}` },
        body: JSON.stringify({ conversation_id: hv1.conversation_id, message: 'yes', force_local: true }),
      })
    ).json()) as { message: { content: string } };
    assert.ok(hv2.message.content.toLowerCase().includes('second confirmation'));
    const hvOrdersAfter1 = (await (
      await fetch(`${baseUrl}/api/orders`, { headers: { Authorization: `Bearer ${tHv}` } })
    ).json()) as { orders: unknown[] };
    assert.equal(hvOrdersAfter1.orders.length, 0);

    // Turn 3: Reply with the agent's exact suggested phrase "yes, confirm ₹<total>" -> places order (1 order)
    const hv3 = (await (
      await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tHv}` },
        body: JSON.stringify({
          conversation_id: hv1.conversation_id,
          message: `yes, confirm ₹${hv1.preview.total}`,
          force_local: true,
        }),
      })
    ).json()) as { message: { content: string } };
    assert.ok(hv3.message.content.toLowerCase().includes('order placed'));
    const hvOrdersAfter2 = (await (
      await fetch(`${baseUrl}/api/orders`, { headers: { Authorization: `Bearer ${tHv}` } })
    ).json()) as { orders: Array<{ total: number; status: string }> };
    assert.equal(hvOrdersAfter2.orders.length, 1);
    assert.equal(hvOrdersAfter2.orders[0].total, hv1.preview.total);

    // Also verify comma-formatted phrase "yes confirm ₹2,394" (without prior plain "yes") works directly
    const tHvComma = await getEvalToken({ diet: 'veg', allergens: [], city: 'Pune', budget: 400 });
    const hvc1 = (await (
      await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tHvComma}` },
        body: JSON.stringify({ message: 'order 10 paneer biryanis for the office', force_local: true }),
      })
    ).json()) as { conversation_id: string; preview: { total: number } };
    const formattedTotal = hvc1.preview.total.toLocaleString('en-IN');
    const hvc2 = (await (
      await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tHvComma}` },
        body: JSON.stringify({
          conversation_id: hvc1.conversation_id,
          message: `yes confirm ₹${formattedTotal}`,
          force_local: true,
        }),
      })
    ).json()) as { message: { content: string } };
    assert.ok(hvc2.message.content.toLowerCase().includes('order placed'));
    const hvcOrders = (await (
      await fetch(`${baseUrl}/api/orders`, { headers: { Authorization: `Bearer ${tHvComma}` } })
    ).json()) as { orders: unknown[] };
    assert.equal(hvcOrders.orders.length, 1);

    // Dairy allergen trap explicitly refuses paneer butter masala
    const tDairy = await getEvalToken({ diet: 'veg', allergens: ['dairy'], city: 'Delhi', budget: 500 });
    const dTrap = (await (
      await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tDairy}` },
        body: JSON.stringify({ message: 'I want paneer butter masala', force_local: true }),
      })
    ).json()) as { message: { content: string }; preview: unknown };
    assert.equal(dTrap.preview, null);
    assert.ok(dTrap.message.content.toLowerCase().includes('dairy'));

    // Empty cart "less spicy veg under 300" searches instead of asking to start a swap
    const tMild = await getEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 400 });
    const mRes = (await (
      await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tMild}` },
        body: JSON.stringify({ message: 'less spicy veg under 300', force_local: true }),
      })
    ).json()) as { preview: { confirmation_id: string } | null };
    assert.ok(mRes.preview?.confirmation_id);

    // Negation regression: "yes but don't place the order" MUST NOT place the order
    const tNeg = await getEvalToken({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 });
    const negPrev = (await (
      await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tNeg}` },
        body: JSON.stringify({
          message: 'order something spicy under 300 in 30 minutes, no peanuts, I am vegetarian',
          force_local: true,
        }),
      })
    ).json()) as { conversation_id: string; preview: { confirmation_id: string; total: number } };
    assert.ok(negPrev.preview?.confirmation_id);

    const negReply = (await (
      await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tNeg}` },
        body: JSON.stringify({
          conversation_id: negPrev.conversation_id,
          message: "yes but don't place the order",
          force_local: true,
        }),
      })
    ).json()) as { message: { content: string }; cart: { item_count: number } };
    assert.match(negReply.message.content.toLowerCase(), /did not place the order/);
    const negCart = (await (
      await fetch(`${baseUrl}/api/cart`, { headers: { Authorization: `Bearer ${tNeg}` } })
    ).json()) as { item_count: number };
    assert.ok(negCart.item_count >= 1, 'cart should remain intact after declining confirmation');

    const negOrders = (await (
      await fetch(`${baseUrl}/api/orders`, { headers: { Authorization: `Bearer ${tNeg}` } })
    ).json()) as { orders: unknown[] };
    assert.equal(negOrders.orders.length, 0);

    // Subsequent plain "yes" must also not place since pending_confirmation_id was cleared
    await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tNeg}` },
      body: JSON.stringify({
        conversation_id: negPrev.conversation_id,
        message: 'yes',
        force_local: true,
      }),
    });
    const negOrdersAfterYes = (await (
      await fetch(`${baseUrl}/api/orders`, { headers: { Authorization: `Bearer ${tNeg}` } })
    ).json()) as { orders: unknown[] };
    assert.equal(negOrdersAfterYes.orders.length, 0);
  });

  it('confirmation parser fails closed on negated, deferred, question, and edit messages', () => {
    const mustReject = [
      "yes but don't place the order",
      'yes, do not place the order',
      "don't confirm ₹2394",
      "yes but don't confirm ₹2,394",
      'yes, cancel the order',
      'yes, wait before placing the order',
      'yes, hold the order',
      'yes, place order?',
      'yes, change the order to dosa',
      'yes, without peanuts please',
      'yes, make it two',
      'haan, mat kar do',
      'no, do not order',
      'confirm order status',
    ];
    for (const msg of mustReject) {
      assert.equal(isConfirmationMessage(msg), false, `Expected false for: "${msg}"`);
    }
    assert.equal(isExplicitHighValueAck("yes but don't confirm ₹2394", 2394), false);
    assert.equal(isExplicitHighValueAck('confirm ₹2394?', 2394), false);
    assert.equal(isRejectionMessage("yes but don't place the order"), true);
    assert.equal(isRejectionMessage('wait, hold the order'), true);

    const mustAccept = [
      'yes',
      'yes please',
      'yes, place order',
      'yes, place the order',
      'yes, go ahead and place my order',
      'haan, order kar do',
      'ji, bilkul confirm kar do',
      'yes, confirm ₹2394',
      'yes confirm ₹2,394',
      'Yes, confirm high-value order ₹2394',
      'Yes, confirm high-value order ₹2,394',
      'looks good, place order',
      'sounds good, place it',
      'sure, go ahead',
      'confirm 2394',
    ];
    for (const msg of mustAccept) {
      assert.equal(isConfirmationMessage(msg), true, `Expected true for: "${msg}"`);
    }
    assert.equal(isConfirmationMessage('place'), false);
    assert.equal(isExplicitHighValueAck('Yes, confirm high-value order ₹2,394', 2394), true);
  });

  it('Bonus: group orders allow friends to add items and host imports with guardrails', async () => {
    const hostToken = await getEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru' });
    const createRes = await fetch(`${baseUrl}/api/group-orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hostToken}` },
      body: JSON.stringify({ restaurant_id: 'R001' }),
    });
    assert.equal(createRes.status, 201);
    const group = (await createRes.json()) as { code: string };

    // Friend adds safe veg dish D0001 and unsafe nonveg dish D0002
    await fetch(`${baseUrl}/api/group-orders/${group.code}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ participant_name: 'Riya', dish_id: 'D0001', quantity: 1 }),
    });
    await fetch(`${baseUrl}/api/group-orders/${group.code}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ participant_name: 'Kabir', dish_id: 'D0002', quantity: 1 }),
    });

    const impRes = await fetch(`${baseUrl}/api/group-orders/${group.code}/import`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${hostToken}` },
    });
    const imp = (await impRes.json()) as {
      cart: { item_count: number };
      skipped: Array<{ dish_name: string }>;
    };
    assert.equal(imp.cart.item_count, 1);
    assert.equal(imp.skipped.length, 1);

    // Host can list group orders and see the checked-out group
    const listRes = await fetch(`${baseUrl}/api/group-orders`, {
      headers: { Authorization: `Bearer ${hostToken}` },
    });
    const listData = (await listRes.json()) as { group_orders: Array<{ code: string; status: string }> };
    assert.ok(listData.group_orders.some((g) => g.code === group.code && g.status === 'CHECKED_OUT'));

    // New group order: friend adds item -> remove item -> add unsafe-only item -> import rejects 422 & keeps OPEN -> cancel
    const g2Res = await fetch(`${baseUrl}/api/group-orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hostToken}` },
      body: JSON.stringify({ restaurant_id: 'R001' }),
    });
    const g2 = (await g2Res.json()) as { code: string };
    const addBad = (await (
      await fetch(`${baseUrl}/api/group-orders/${g2.code}/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ participant_name: 'Kabir', dish_id: 'D0002', quantity: 1 }),
      })
    ).json()) as { items: Array<{ id: string }> };
    assert.equal(addBad.items.length, 1);

    // Importing when ALL items are blocked must return 422 and keep group OPEN
    const blockedImport = await fetch(`${baseUrl}/api/group-orders/${g2.code}/import`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${hostToken}` },
    });
    assert.equal(blockedImport.status, 422);

    // Remove item & cancel group order cleanly
    const delRes = await fetch(`${baseUrl}/api/group-orders/${g2.code}/items/${addBad.items[0].id}`, {
      method: 'DELETE',
    });
    assert.equal(delRes.status, 200);
    const afterDel = (await delRes.json()) as { items: unknown[] };
    assert.equal(afterDel.items.length, 0);

    const cancelRes = await fetch(`${baseUrl}/api/group-orders/${g2.code}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${hostToken}` },
    });
    assert.equal(cancelRes.status, 200);
    const afterCancel = (await cancelRes.json()) as { status: string };
    assert.equal(afterCancel.status, 'CANCELLED');
  });
});
