// Order Source Tracker, GitHub version: reads orders from Shopify and locks them, so that only the department link can open them.
// This repository, its published files and its run logs are public. Never print shop data here, and never publish it unlocked.

const API_VERSION = '2026-10';
const HISTORY_DAYS = 59; // Shopify lets an app read the last 60 days of orders unless it grants more.
const IST = 19800000;
const PAD = 131072; // Files are padded to steps of 128 KB, so that their size does not give away the number of orders.

const VISIT = '{ source landingPage utmParameters { source medium campaign } }';
const ORDER = `id name createdAt updatedAt test cancelledAt displayFinancialStatus discountCodes
  currentTotalPriceSet { shopMoney { amount } } customAttributes { key value } lineItems(first: 3) { nodes { title quantity } pageInfo { hasNextPage } }
  customerJourneySummary { ready momentsCount { count } daysToConversion customerOrderIndex firstVisit ${VISIT} lastVisit ${VISIT} }`;
const LIST = `query($after: String, $q: String, $key: OrderSortKeys, $rev: Boolean) {
  orders(first: 50, after: $after, query: $q, sortKey: $key, reverse: $rev) { pageInfo { hasNextPage endCursor } nodes { ${ORDER} } } }`;
const BY_ID = `query($ids: [ID!]!) { nodes(ids: $ids) { ... on Order { ${ORDER} } } }`;

export function nameSource(referrer, utmSource, utmMedium) {
  const r = (referrer || '').toLowerCase(), u = (utmSource || '').toLowerCase(), m = (utmMedium || '').toLowerCase();
  const has = (...w) => w.some((x) => r.includes(x) || u.includes(x));
  if (has('gemini', 'perplexity', 'claude', 'copilot', 'meta ai')) return 'Other AI assistants';
  if (has('chatgpt', 'openai')) return m === 'cpc' ? 'ChatGPT ads' : 'ChatGPT answers';
  if (has('whatsapp')) return m === 'cart_recovery' ? 'WhatsApp cart reminder' : 'WhatsApp, other';
  const ig = r.includes('instagram') || ['ig', 'igshopping', 'instagram'].includes(u), fb = r.includes('facebook');
  if (m.startsWith('paid') && ['facebook', 'meta', 'instagram', 'ig', 'fb'].includes(u)) return ig ? 'Instagram ads' : fb ? 'Facebook ads' : 'Meta ads, app not known';
  if (ig) return 'Instagram, not ads';
  if (fb || r.includes('threads') || ['facebook', 'meta', 'fb'].includes(u)) return 'Facebook, not ads';
  if (has('youtube')) return 'YouTube';
  if (u === 'google' && m === 'product_sync') return 'Google free listings';
  if (r === 'android' || r.includes('quicksearchbox') || r.includes('android.gm')) return 'Google app or Gmail on Android';
  if (has('gmail') || m === 'email') return 'Email';
  if (has('google')) return 'Google search';
  if (has('bing', 'yahoo', 'duckduckgo', 'brave', 'yep', 'msn', 'baidu', 'ecosia')) return 'Other search engines';
  if (has('drishtiias')) return 'Drishti IAS website';
  if (!u && (!r || ['direct', 'shop', 'unknown'].includes(r) || ['drishtipublications', 'shopify', 'easebuzz', 'judge'].some((x) => r.includes(x)))) return 'Direct or unknown';
  return 'Other websites';
}

// What the buyer clicked. banner-clicks.liquid writes '_banner_clicks' on the cart as "day | component › item | ...".
// The shop's popup writes 'Order source' by itself.
export function clickedOf(attributes, day) {
  const at = (k) => ((attributes || []).find((a) => a.key === k) || {}).value || '';
  const [when, ...labels] = at('_banner_clicks').split(' | ');
  const out = when === day ? labels.map((l) => l.trim().slice(0, 160)).filter((l) => l.includes(' › ')).slice(0, 8) : [];
  if (/popup/i.test(at('Order source'))) out.push('Opening popup › ' + at('Order source').trim().slice(0, 100));
  return [...new Set(out)];
}

export function toRow(o) {
  const j = o.customerJourneySummary || {}, f = j.firstVisit || {}, l = j.lastVisit || {}, fu = f.utmParameters || {}, lu = l.utmParameters || {};
  const waiting = 'Being worked out by Shopify', day = new Date(Date.parse(o.createdAt) + IST).toISOString().slice(0, 10), items = o.lineItems || { nodes: [] };
  return {
    id: o.id.match(/\d+$/)[0], name: o.name, created: o.createdAt, day,
    value: Number(o.currentTotalPriceSet.shopMoney.amount), status: o.cancelledAt ? 'CANCELLED' : o.displayFinancialStatus || '', codes: (o.discountCodes || []).join(', '),
    ready: j.ready ? 1 : 0, visits: j.momentsCount ? j.momentsCount.count : null, days: j.daysToConversion ?? null, order_index: j.customerOrderIndex ?? null,
    closed_by: j.ready ? nameSource(l.source, lu.source, lu.medium) : waiting, first_from: j.ready ? nameSource(f.source, fu.source, fu.medium) : waiting,
    campaign: lu.campaign || fu.campaign || '', landing: (f.landingPage || '').replace(/^https?:\/\/[^/]+/, '').split('?')[0],
    items: items.nodes.map((n) => n.title + (n.quantity > 1 ? ' × ' + n.quantity : '')).join(', ') + (items.pageInfo && items.pageInfo.hasNextPage ? ' and more' : ''), clicked: clickedOf(o.customAttributes, day),
  };
}

async function connect(env) {
  const get = env.fetch || fetch, pause = env.pause || ((ms) => new Promise((go) => setTimeout(go, ms)));
  const res = await get(`https://${env.SHOP}/admin/oauth/access_token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: env.CLIENT_ID, client_secret: env.CLIENT_SECRET }) });
  if (!res.ok) throw new Error(`Shopify refused the app's sign-in (${res.status}). Check CLIENT_ID, CLIENT_SECRET and that the app is installed.`);
  const token = (await res.json()).access_token;
  return async (query, variables) => {
    let r, body;
    for (let tries = 0; ; tries++) { // Shopify limits how fast an app may read. Wait as long as it needs, then ask again.
      r = await get(`https://${env.SHOP}/admin/api/${API_VERSION}/graphql.json`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token }, body: JSON.stringify({ query, variables }) });
      body = await r.json().catch(() => ({}));
      const busy = r.status === 429 || r.status >= 500 || (Array.isArray(body.errors) && body.errors.some((e) => e.extensions && e.extensions.code === 'THROTTLED'));
      if (!busy || tries === 4) break;
      const c = (body.extensions || {}).cost || {}, s = c.throttleStatus || {}, need = (c.requestedQueryCost - s.currentlyAvailable) / s.restoreRate;
      await pause(Math.min(20, Math.max(1, need || 2 * (tries + 1))) * 1000);
    }
    if (!r.ok || body.errors) throw new Error('Shopify: ' + JSON.stringify(body.errors || r.status).slice(0, 400));
    return body.data;
  };
}

// store = { rows: Map of order id to row, state: {} }. A failure keeps everything read so far and leaves a message for the page.
export async function sync(store, env, now = Date.now()) {
  const st = store.state, stopAt = Date.now() + (env.minutes ?? 8) * 60000;
  const save = (nodes) => { for (const o of nodes) if (o && o.id && !o.test) { const r = toRow(o); store.rows.set(r.id, r); } };
  try {
    const gql = await connect(env);
    // 1. Orders that are new or changed since the last run.
    st.changed_since ||= new Date(now - 3600000).toISOString();
    for (let after = null, since = st.changed_since; ;) {
      const page = (await gql(LIST, { after, q: `updated_at:>='${since}'`, key: 'UPDATED_AT', rev: false })).orders;
      save(page.nodes);
      if (page.nodes.length) st.changed_since = page.nodes[page.nodes.length - 1].updatedAt;
      after = page.pageInfo.endCursor;
      if (!page.pageInfo.hasNextPage || Date.now() > stopAt) break;
    }
    // 2. Shopify takes a while to work out a journey, so ask again for recent orders without one.
    const edge = new Date(now - 4 * 864e5).toISOString(), waiting = [...store.rows.values()].filter((r) => !r.ready && r.created > edge).sort((a, b) => (a.created < b.created ? 1 : -1)).slice(0, 50);
    if (waiting.length) save((await gql(BY_ID, { ids: waiting.map((r) => 'gid://shopify/Order/' + r.id) })).nodes);
    // 3. Past orders, newest first. If time runs out, the next run goes on from the same place.
    st.history_from ||= new Date(now - HISTORY_DAYS * 864e5).toISOString();
    while (st.history !== 'done' && Date.now() < stopAt) {
      const page = (await gql(LIST, { after: st.history || null, q: `created_at:>='${st.history_from}'`, key: 'CREATED_AT', rev: true })).orders;
      save(page.nodes);
      st.history = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : 'done';
    }
    st.last_sync = new Date(now).toISOString(); st.last_error = '';
  } catch (e) { st.last_error = e.message; }
}

// ---- Locking: gzip, padding, then AES-256-GCM with a key made from VIEW_KEY ----
const b64 = (u) => btoa(String.fromCharCode(...u)), unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
export const newSalt = () => b64(crypto.getRandomValues(new Uint8Array(16)));
export async function lockOf(viewKey, salt) {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(viewKey), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations: 200000 }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function seal(lock, text) {
  const gz = await through(new TextEncoder().encode(text), new CompressionStream('gzip')), plain = new Uint8Array(Math.ceil((gz.length + 4) / PAD) * PAD), iv = crypto.getRandomValues(new Uint8Array(12));
  new DataView(plain.buffer).setUint32(0, gz.length); plain.set(gz, 4);
  const shut = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, lock, plain)), out = new Uint8Array(12 + shut.length);
  out.set(iv); out.set(shut, 12); return out;
}
export async function unseal(lock, bytes) {
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, lock, bytes.slice(12)));
  return new TextDecoder().decode(await through(plain.slice(4, 4 + new DataView(plain.buffer).getUint32(0)), new DecompressionStream('gzip')));
}
const hash = async (bytes) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 24);

// Reads back what the last run published. get(name) gives the file's bytes, or null when it does not exist.
// Gives null when nothing was published yet. Throws when files do not belong together, so that history is never overwritten by half a copy.
export async function load(get, viewKeys) {
  const first = await get('index.json'), index = first && JSON.parse(new TextDecoder().decode(first));
  if (!index || !index.files) return null;
  const shut = await get('state.bin');
  if (!shut || await hash(shut) !== index.files.state) throw new Error('The published files are being replaced. The next run will try again.');
  let lock, state;
  for (const [i, k] of viewKeys.entries()) { try { lock = await lockOf(k, index.salt); state = JSON.parse(await unseal(lock, shut)); state.rekey = i > 0; break; } catch { /* try the older key */ } }
  if (!state) throw new Error('VIEW_KEY does not open the published data. If you changed it, add the former key as OLD_VIEW_KEY.');
  const store = { rows: new Map(), state, salt: index.salt, kept: {} };
  for (const [month, h] of Object.entries(state.files)) {
    const bytes = await get(month + '.bin');
    if (!bytes || await hash(bytes) !== h) throw new Error('The published files are being replaced. The next run will try again.');
    const text = await unseal(lock, bytes);
    for (const r of JSON.parse(text)) store.rows.set(r.id, r);
    store.kept[month] = { text, bytes };
  }
  return store;
}

// Gives the files to publish: one locked file per month, one for the state, and index.json, which only holds the salt and fingerprints.
export async function pack(store, viewKey) {
  const rekey = !store.salt || store.state.rekey, salt = rekey ? newSalt() : store.salt, lock = await lockOf(viewKey, salt), months = {}, out = {}, files = {};
  for (const r of [...store.rows.values()].sort((a, b) => (a.created < b.created ? 1 : a.created > b.created ? -1 : 0))) (months[r.day.slice(0, 7)] ||= []).push(r);
  for (const [m, rows] of Object.entries(months)) {
    const text = JSON.stringify(rows), old = store.kept && store.kept[m]; // An unchanged month is published again as it was.
    out[m + '.bin'] = !rekey && old && old.text === text ? old.bytes : await seal(lock, text);
    files[m] = await hash(out[m + '.bin']);
  }
  const { rekey: _, ...state } = store.state;
  out['state.bin'] = await seal(lock, JSON.stringify({ ...state, files }));
  out['index.json'] = new TextEncoder().encode(JSON.stringify({ v: 1, salt, files: { ...files, state: await hash(out['state.bin']) } }));
  return out;
}
