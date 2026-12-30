// Run by GitHub Actions every few minutes: reads the last published data, adds what changed in Shopify, and writes ./site for GitHub Pages.
// Its log is public, so it prints no shop data.
import { appendFile, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { load, pack, sync } from './core.mjs';
import { addPictures } from './pictures.mjs';

const { SHOP, CLIENT_ID, CLIENT_SECRET, VIEW_KEY, OLD_VIEW_KEY, PAGES_URL, BACKUP_DIR, GITHUB_OUTPUT } = process.env;
const live = async (name) => {
  const r = await fetch(`${PAGES_URL.replace(/\/$/, '')}/${name}?t=${Date.now()}`, { cache: 'no-store' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`GitHub Pages answered ${r.status}. The next run will try again.`);
  return new Uint8Array(await r.arrayBuffer());
};
const backup = async (name) => { try { return new Uint8Array(await readFile(`${BACKUP_DIR}/${name}`)); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
const publish = async (files) => { await mkdir('site', { recursive: true }); await copyFile('page.html', 'site/index.html'); for (const [name, bytes] of Object.entries(files)) await writeFile('site/' + name, bytes); };

const missing = [!CLIENT_ID && 'CLIENT_ID', !CLIENT_SECRET && 'CLIENT_SECRET', !(VIEW_KEY && VIEW_KEY.length >= 40) && 'VIEW_KEY (40 or more random characters)'].filter(Boolean);
if (missing.length) {
  const now = await live('index.json');
  if (await backup('index.json') || (now && JSON.parse(new TextDecoder().decode(now)).files)) throw new Error('A secret is missing: ' + missing.join(', ') + '. The published page was left as it is.');
  await publish({ 'index.json': JSON.stringify({ missing }) });
  console.log('Setup is not finished. Still needed: ' + missing.join(', ') + '.');
} else {
  const keys = [VIEW_KEY, OLD_VIEW_KEY].filter(Boolean);
  const store = await load(live, keys) || await load(backup, keys) || { rows: new Map(), state: {} };
  await sync(store, { SHOP, CLIENT_ID, CLIENT_SECRET });
  try { await addPictures(store); } catch { console.log('Pictures could not be read from the shop this time.'); }
  store.state.admin = `https://admin.shopify.com/store/${SHOP.split('.')[0]}/orders/`;
  const due = Date.now() - (store.state.backup_at || 0) > 864e5 && store.rows.size > 0;
  if (due) store.state.backup_at = Date.now();
  await publish(await pack(store, VIEW_KEY));
  await appendFile(GITHUB_OUTPUT, `backup=${due}\n`);
  console.log(store.state.last_error ? 'Finished, but Shopify could not be read. The page says why.' : 'Finished.');
}
