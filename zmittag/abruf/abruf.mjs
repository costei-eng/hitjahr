// Liest die Tagesmenüs der vier Restaurants (Bern Wankdorf) und schreibt menues.json.
// Aufruf: node abruf.mjs <alte menues.json oder -> <Ziel>
import { chromium } from 'playwright';
import fs from 'node:fs';
const [, , ALT, ZIEL] = process.argv;
const X = fs.readFileSync(new URL('./extract.js', import.meta.url), 'utf8');
const FOOD = 'https://app.food2050.ch/de/zfv/sbb/sole/menu/week/mittagsverpflegung';
const POST = 'https://sv-gastronomie.ch/menu/Post,%20Restaurant%20Espace,%20Bern/Mittagsmen%C3%BC';
const iso = d => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' });
const heute = iso(new Date());
let alt = { tage: {} };
try { alt = JSON.parse(fs.readFileSync(ALT, 'utf8')); } catch { /* erster Lauf */ }
const voll = t => t && ['sole', 'luna', 'gira', 'post'].every(k => t[k]?.items?.length);
// Heute und nächster Werktag immer neu; die übrigen Tage bis nächsten Montag nur, wenn sie fehlen (Reserve)
const tage = [];
for (let i = 0, n = 0; i < 8; i++) {
  const d = new Date(heute + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + i);
  const w = d.getUTCDay(); if (w === 0 || w === 6) continue;
  const s = iso(d); if (n++ < 2 || !voll(alt.tage[s])) tage.push(s);
  if (w === 1 && i) break;
}
const montag = s => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return iso(d); };
const neu = { stand: new Date().toISOString(), tage: {} }, log = [];
for (const [k, v] of Object.entries(alt.tage)) if (k >= heute) neu.tage[k] = v;
const b = await chromium.launch();
const ctx = await b.newContext({ locale: 'de-CH', timezoneId: 'Europe/Zurich', viewport: { width: 1100, height: 900 } });
async function lies(art, url, tag) {
  const p = await ctx.newPage();
  try {
    await p.addInitScript(t => { window.__zmDay = t; }, tag);
    await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    if (art === 'post' && montag(tag) > montag(heute)) { // Wochenauswahl: zweiter Eintrag = nächste Woche
      await p.locator('[role=tab]').first().waitFor({ timeout: 90000 });
      await p.evaluate(() => document.querySelectorAll('[id*=onetrust],[id*=cookiescript]').forEach(e => e.remove()));
      await p.locator('main [role=combobox]').first().click({ force: true });
      await p.locator('[role=option]').nth(1).click({ timeout: 10000 });
    }
    for (const t0 = Date.now(); Date.now() - t0 < 90000;) {
      const r = await p.evaluate(([x, a]) => { if (!window.__zm) (0, eval)(x); return window.__zm.poll(a); }, [X, art]).catch(() => '');
      if (r) return JSON.parse(r);
      await p.waitForTimeout(700);
    }
    log.push(`${tag} ${art}: nichts gefunden – ${p.url()} – ${(await p.innerText('body').catch(() => '')).replace(/\s+/g, ' ').slice(0, 300)}`);
  } catch (e) { log.push(`${tag} ${art}: ${String(e).slice(0, 300)}`); } finally { await p.close(); }
  return {};
}
for (const tag of tage) {
  const r = { ...await lies('food', FOOD, tag), ...await lies('post', POST, tag) };
  const t = neu.tage[tag] ??= {};
  for (const k of ['sole', 'luna', 'gira', 'post']) {
    const x = r[k];
    if (x?.items?.length) t[k] = { items: x.items.map(({ url, ...i }) => i), um: new Date().toISOString() };
    else log.push(`${tag} ${k}: ${x?.error || 'kein Menü'}`);
  }
}
await b.close();
neu.hinweise = log;
fs.writeFileSync(ZIEL, JSON.stringify(neu, null, 1));
console.log(log.join('\n') || 'alles gelesen');
