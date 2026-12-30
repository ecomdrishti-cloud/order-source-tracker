// Finds a small picture for everything a buyer clicked, from the shop's public pages. No order data is sent anywhere.
// A banner shows its own picture. A keyword or link shows the product it leads to, or the first product of its collection.
// Pictures are remembered in state.pics, so a banner keeps its picture after it leaves the shop.
export const SHOP_SITE = 'https://drishtipublications.com';
const PLACES = { // Where each component starts in the page. The names are those in banner-clicks.liquid.
  'Main banner carousel': /class="acb[\s"]/, 'Giveaway strip': /id="[^"]*lakshya_giveaway"/, 'Book strip (product page)': /class="dp-strip__inner/,
  'Offer banner (product page)': /class="croma-offer-banner/, 'Footer keywords': /class="footer-popular-searches/, 'Footer links': /class="custom-footer/,
};
const plain = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const tidy = (s) => plain(s).replace(/[\s|›]+/g, ' ').trim().slice(0, 80);
const attr = (tag, name) => (tag.match(new RegExp('\\s' + name + '="([^"]*)"')) || [])[1] || '';
const same = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

// Only the shop's own picture addresses are accepted. Gives '' for anything else.
export function pictureUrl(src) {
  let u; try { u = new URL(plain(src), SHOP_SITE); } catch { return ''; }
  if (u.protocol !== 'https:' || !(u.host === 'cdn.shopify.com' || (u.host === new URL(SHOP_SITE).host && u.pathname.startsWith('/cdn/')))) return '';
  u.searchParams.set('width', '240'); return u.href;
}

// The links of one component: the names the shop's click note could give them, their picture and their target.
export function linksIn(html, component) {
  const place = PLACES[component], at = place ? html.search(place) : -1; if (at < 0) return [];
  const from = html.lastIndexOf('<', at), next = Object.entries(PLACES).filter(([name]) => name !== component).map(([, p]) => html.slice(at + 20).search(p)).filter((n) => n >= 0);
  const part = html.slice(from, component === 'Footer links' || !next.length ? undefined : at + 20 + Math.min(...next));
  return [...part.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)].map(([a]) => {
    const open = a.slice(0, a.indexOf('>') + 1), pic = a.match(/<img\b[^>]*>/) || [''], video = a.match(/<video\b[^>]*>/) || [''];
    return { names: [attr(pic[0], 'alt'), attr(video[0], 'aria-label'), attr(open, 'aria-label'), a.replace(/<[^>]*>/g, ' ')].map(tidy).filter(Boolean), picture: pictureUrl(attr(pic[0], 'src') || attr(video[0], 'poster') || 'x:'), href: plain(attr(open, 'href')) };
  });
}

export async function addPictures(store, { get = fetch, now = Date.now(), limit = 12 } = {}) {
  const st = store.state, pics = (st.pics ||= {}), clicked = new Set([...store.rows.values()].flatMap((r) => r.clicked));
  const missing = [...clicked].filter((l) => !pics[l]), hourly = !(now - (st.pics_at || 0) < 3600000);
  if (!hourly && !missing.some((l) => !(l in pics))) return;
  st.pics_at = now;
  const ask = async (path, kind) => { const r = await get(SHOP_SITE + path, { signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error('The shop answered ' + r.status); return r[kind](); };
  const home = await ask('/', 'text'); let product;
  for (const l of linksIn(home, 'Main banner carousel')) if (l.picture && l.names[0]) pics['Main banner carousel › ' + l.names[0]] = l.picture;
  const search = async (words, exact) => {
    const found = (await ask('/search/suggest.json?resources[type]=product&resources[limit]=3&q=' + encodeURIComponent(words), 'json')).resources.results.products;
    const hit = exact ? found.find((p) => same(p.title).startsWith(same(words))) : found[0]; return hit ? pictureUrl(hit.image) : '';
  };
  const target = async (href) => {
    const u = new URL(href, SHOP_SITE), [, kind, handle] = u.pathname.match(/\/(products|collections)\/([^/]+)/) || [];
    if (u.host !== new URL(SHOP_SITE).host) return '';
    if (kind === 'products') return pictureUrl((await ask('/products/' + handle + '.js', 'json')).featured_image || 'x:');
    if (kind === 'collections') { const p = (await ask('/collections/' + handle + '/products.json?limit=1', 'json')).products[0]; return p && p.images[0] ? pictureUrl(p.images[0].src) : ''; }
    return u.pathname.endsWith('/search') && u.searchParams.get('q') ? search(u.searchParams.get('q'), false) : '';
  };
  for (const label of missing.sort((a, b) => (a in pics) - (b in pics)).slice(0, limit)) {
    pics[label] = '';
    try {
      const [component, ...rest] = label.split(' › '), item = rest.join(' › ');
      if (component === 'Opening popup') { pics[label] = await target('/products/drishti-ias-gs-foundation-all-in-one-combo-for-pre-mains-22-books-set-hindi-medium'); continue; }
      let html = home;
      if (component.endsWith('(product page)')) { const path = (home.match(/href="(\/products\/[^"?#]+)/) || [])[1]; html = product ??= path ? await ask(path, 'text') : ''; }
      const links = linksIn(html, component), hit = links.find((l) => l.names.some((n) => n === item || item.endsWith(': ' + n)));
      if (component === 'Offer banner (product page)') pics[label] = hit ? hit.picture : '';
      else if (hit) pics[label] = hit.picture || await target(hit.href);
      else if (component === 'Book strip (product page)') pics[label] = await search(item.slice(item.indexOf(': ') + 1).trim(), true);
    } catch { /* tried again within the hour */ }
  }
}
