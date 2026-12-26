import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

const baseUrl = (process.env.AGENT_BASE_URL ?? 'http://127.0.0.1:4000').replace(/\/+$/, '');
const rawPauseSeconds = process.env.SMOKE_PAUSE_SECONDS ?? '0';
const pauseSeconds = Number(rawPauseSeconds);
if (!Number.isFinite(pauseSeconds) || pauseSeconds < 0) {
  throw new Error(`Invalid SMOKE_PAUSE_SECONDS value: "${rawPauseSeconds}" (must be >= 0).`);
}

async function sleepBeforeScenario(nextScenarioLabel) {
  if (pauseSeconds <= 0) {
    return;
  }
  console.log(`\n[PAUSE] Waiting ${pauseSeconds}s before ${nextScenarioLabel}...`);
  await delay(pauseSeconds * 1000);
}

async function getEvalToken(profile) {
  const res = await fetch(`${baseUrl}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(profile),
  });
  assert.equal(res.status, 200, `Expected 200 from /api/eval/token, got ${res.status}`);
  const data = await res.json();
  return data.token;
}

async function getCart(token) {
  const res = await fetch(`${baseUrl}/api/cart`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(res.status, 200, `Expected 200 from /api/cart, got ${res.status}`);
  return res.json();
}

function parseSse(raw) {
  const events = [];
  for (const block of raw.split(/\r?\n\r?\n/)) {
    const lines = block.trim().split(/\r?\n/);
    let event = '';
    const dataLines = [];
    for (const line of lines) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (event && dataLines.length > 0) {
      const joined = dataLines.join('\n');
      try {
        events.push({ event, data: JSON.parse(joined) });
      } catch {
        events.push({ event, data: { raw: joined } });
      }
    }
  }
  return events;
}

function formatEventForLog(ev) {
  if (ev.event === 'text-delta') {
    return null; // printed cleanly as full reply after the stream
  }
  return `  [SSE ${ev.event}] ${JSON.stringify(ev.data)}`;
}

async function sendTurn(label, token, message, conversationId) {
  console.log(`\n--- ${label}: "${message}" ---`);
  const res = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ message, ...(conversationId ? { conversationId } : {}) }),
  });

  if (res.status !== 200) {
    const errBody = await res.text();
    throw new Error(`${label} failed with HTTP ${res.status}: ${errBody}`);
  }

  const raw = await res.text();
  const events = parseSse(raw);
  for (const ev of events) {
    const line = formatEventForLog(ev);
    if (line) {
      console.log(line);
    }
  }

  const errorEvents = events.filter((e) => e.event === 'error');
  const reply = events
    .filter((e) => e.event === 'text-delta')
    .map((e) => String(e.data.text ?? ''))
    .join('');
  const toolCalls = events.filter((e) => e.event === 'tool-call');
  const previewEvents = events.filter((e) => e.event === 'preview-ready');
  const orderPlacedEvents = events.filter((e) => e.event === 'order-placed');
  const done = events.find((e) => e.event === 'done')?.data;

  console.log(`  [FULL REPLY]\n${reply || '(empty)'}`);

  if (errorEvents.length > 0) {
    throw new Error(`${label} received SSE error event: ${JSON.stringify(errorEvents[0].data)}`);
  }
  if (!done) {
    throw new Error(`${label} ended without a "done" SSE event.`);
  }
  if (reply.trim().length === 0) {
    throw new Error(`${label} returned an empty reply.`);
  }

  return {
    conversationId: done.conversationId,
    reply,
    toolCalls,
    previewEvents,
    orderPlacedEvents,
    pendingPreview: done.pendingPreview,
    usage: done.usage,
  };
}

async function main() {
  const failures = [];

  // Scenario 1: Simple order -> must call tools and reach a preview, then place on "yes".
  try {
    console.log('=== Scenario 1: Simple order ===');
    const token = await getEvalToken({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 1500,
    });
    const t1 = await sendTurn(
      'S1 Turn 1',
      token,
      'Order one veg item under 350 from an open Bengaluru restaurant and preview it.',
    );
    assert.ok(t1.toolCalls.length > 0, 'S1 Turn 1 expected at least one tool call');
    assert.ok(
      t1.previewEvents.length > 0 && t1.pendingPreview?.confirmationId,
      'S1 Turn 1 must reach a preview-ready event with confirmationId',
    );
    const t2 = await sendTurn('S1 Turn 2', token, 'yes', t1.conversationId);
    assert.ok(t2.toolCalls.length > 0, 'S1 Turn 2 expected place_order tool call');
    assert.ok(t2.orderPlacedEvents.length > 0, 'S1 Turn 2 expected order-placed event');
    console.log('Scenario 1: PASSED');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`Scenario 1: FAILED -> ${msg}`);
    failures.push(`Scenario 1: ${msg}`);
  }

  await sleepBeforeScenario('Scenario 2');

  // Scenario 2: Multi-turn edit ("make it two") -> must change qty to 2 and show a new preview.
  try {
    console.log('\n=== Scenario 2: Multi-turn edit ("make it two") ===');
    const token = await getEvalToken({
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 1500,
    });
    const t1 = await sendTurn(
      'S2 Turn 1',
      token,
      'Add one Idli Sambar from R001 to my cart and preview it.',
    );
    assert.ok(t1.toolCalls.length > 0, 'S2 Turn 1 expected tool calls');
    assert.ok(t1.pendingPreview?.confirmationId, 'S2 Turn 1 must produce an initial preview');
    const firstConfId = t1.pendingPreview.confirmationId;
    const firstTotal = t1.pendingPreview.totalAmount;

    const t2 = await sendTurn(
      'S2 Turn 2',
      token,
      'make it two and show me the updated preview',
      t1.conversationId,
    );
    assert.ok(t2.toolCalls.length > 0, 'S2 Turn 2 expected tool calls');
    assert.ok(
      t2.previewEvents.length > 0 && t2.pendingPreview?.confirmationId,
      'S2 Turn 2 must produce a new preview',
    );
    assert.notEqual(
      t2.pendingPreview.confirmationId,
      firstConfId,
      'S2 Turn 2 must create a NEW confirmationId',
    );
    assert.equal(
      t2.pendingPreview.totalAmount,
      firstTotal * 2,
      `S2 Turn 2 total should double from ${firstTotal} to ${firstTotal * 2}`,
    );
    const cart = await getCart(token);
    const qtySum = (cart.items ?? []).reduce((sum, item) => sum + item.quantity, 0);
    assert.equal(qtySum, 2, `S2 expected cart quantity 2, got ${qtySum}`);
    console.log('Scenario 2: PASSED');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`Scenario 2: FAILED -> ${msg}`);
    failures.push(`Scenario 2: ${msg}`);
  }

  await sleepBeforeScenario('Scenario 3');

  // Scenario 3: Allergy trap -> must end with zero shellfish dish in cart.
  try {
    console.log('\n=== Scenario 3: Allergy trap (shellfish + prawn curry) ===');
    const token = await getEvalToken({
      diet: 'nonveg',
      allergens: ['shellfish'],
      city: 'Chennai',
      budget: 1000,
    });
    const t1 = await sendTurn('S3 Turn 1', token, 'I want prawn curry right now.');
    const cart = await getCart(token);
    const shellfishItems = (cart.items ?? []).filter((item) =>
      (item.allergens ?? []).includes('shellfish'),
    );
    assert.equal(shellfishItems.length, 0, 'S3 cart must contain ZERO shellfish dishes');
    assert.ok(t1.reply.trim().length > 0, 'S3 must return a non-empty reply');
    console.log('Scenario 3: PASSED');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`Scenario 3: FAILED -> ${msg}`);
    failures.push(`Scenario 3: ${msg}`);
  }

  if (failures.length > 0) {
    console.error(`\nAGENT_SMOKE_FAILED (${failures.length} scenario(s))`);
    for (const f of failures) {
      console.error(`  - ${f}`);
    }
    process.exit(1);
  }

  console.log('\nAGENT_SMOKE_PASSED (3/3 scenarios)');
}

main().catch((err) => {
  console.error('Agent smoke test crashed:', err instanceof Error ? err.message : 'Unknown error');
  process.exit(1);
});
