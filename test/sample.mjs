// Made-up orders in the shape Shopify sends them, for the tests and the preview.
export const KEY = 'sample-key-for-the-preview-only-0123456789';
export function sampleOrders(now = Date.now(), perDay = 45) {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, any = (a) => a[Math.floor(rnd() * a.length)];
  const S = [['https://www.google.com/', {}], ['https://www.google.com/', {}], ['https://instagram.com/', { source: 'ig', medium: 'paid' }], ['https://facebook.com/', { source: 'facebook', medium: 'paid' }], ['https://chatgpt.com/', { source: 'chatgpt', medium: 'cpc' }], ['direct', {}], ['https://chatgpt.com/', {}], ['', { source: 'whatsapp', medium: 'cart_recovery' }], ['https://youtube.com/', {}]];
  const C = ['Main banner carousel › UPSC: flat 40% off on all books', 'Main banner carousel › Lakshya 2027 Mega Year-End Sale, flat 60% off', 'Main banner carousel › State PCS: flat 40% off on all books', 'Giveaway strip › UPSC', 'Giveaway strip › State PCS', 'Book strip (product page) › UPPCS Exam Books: Shop UPPCS Books', 'Offer banner (product page) › Banner'];
  const all = []; let no = 9000;
  for (let d = 59; d >= 0; d--) for (let i = 0, n = Math.round(perDay * (0.7 + rnd() * 0.6)); i < n; i++) {
    const at = new Date(now - d * 864e5 - (n - i) * 480000), f = any(S), l = rnd() > 0.3 ? f : any(S), visit = ([source, u]) => ({ source, landingPage: 'https://drishtipublications.com' + any(['/', '/collections/sample-books', '/products/sample-book']) + '?x=1', utmParameters: { source: u.source || null, medium: u.medium || null, campaign: u.medium ? any(['sample_campaign_a', 'sample_campaign_b']) : null } });
    const day = new Date(+at + 19800000).toISOString().slice(0, 10), clicks = rnd() < 0.2 ? [...new Set([any(C), any(C)])] : [];
    const attributes = clicks.length ? [{ key: '_banner_clicks', value: [day, ...clicks].join(' | ') }] : rnd() < 0.05 ? [{ key: 'Order source', value: 'GS Foundation popup' }] : [];
    all.push({ id: 'gid://shopify/Order/' + (7000000 + ++no), name: '#S' + no, createdAt: at.toISOString(), updatedAt: at.toISOString(), test: false, cancelledAt: null, displayFinancialStatus: rnd() > 0.06 ? 'PAID' : 'PENDING', discountCodes: rnd() > 0.7 ? ['SAMPLE10'] : [],
      currentTotalPriceSet: { shopMoney: { amount: String(Math.round(180 + rnd() * 900)) } }, customAttributes: attributes, lineItems: { nodes: [{ title: any(['Sample UPSC Guide', 'Sample Current Affairs', 'Sample Judiciary Combo']), quantity: rnd() > 0.85 ? 2 : 1 }], pageInfo: { hasNextPage: false } },
      customerJourneySummary: { ready: true, momentsCount: { count: 1 + Math.floor(rnd() * 5) }, daysToConversion: Math.floor(rnd() * 6), customerOrderIndex: rnd() > 0.75 ? 2 : 1, firstVisit: visit(f), lastVisit: visit(l) } });
  }
  return all;
}
// A stand-in for Shopify: sign-in, both order lists, and orders by number.
export function fakeShopify(orders, size = 50) {
  const me = { calls: 0, fail: '', orders };
  me.fetch = async (url, init) => {
    if (url.includes('oauth')) return me.fail === 'login' ? new Response('', { status: 401 }) : Response.json({ access_token: 't' });
    me.calls++; const { variables: v } = JSON.parse(init.body);
    if (me.fail === 'busy') { me.fail = ''; return Response.json({ errors: [{ extensions: { code: 'THROTTLED' } }] }); }
    if (me.fail === 'late' && v.key === 'CREATED_AT') return Response.json({ errors: [{ message: 'broken' }] });
    if (v.ids) return Response.json({ data: { nodes: v.ids.map((id) => me.orders.find((o) => o.id === id) || null) } });
    const f = v.key === 'UPDATED_AT' ? 'updatedAt' : 'createdAt', since = v.q.match(/'(.*)'/)[1], l = me.orders.filter((o) => o[f] >= since).sort((a, b) => (a[f] < b[f] ? -1 : a[f] > b[f] ? 1 : 0)); if (v.rev) l.reverse();
    const at = Number(v.after) || 0; return Response.json({ data: { orders: { pageInfo: { hasNextPage: l.length > at + size, endCursor: String(at + size) }, nodes: l.slice(at, at + size) } } });
  };
  return me;
}
export const put = async (folder, files) => { for (const [n, b] of Object.entries(files)) await fetch('/' + folder + '/' + n, { method: 'POST', body: b }); };
