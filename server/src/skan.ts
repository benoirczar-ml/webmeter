import * as cheerio from 'cheerio';
import { zbierzKontekst } from './core/kontekst.ts';
import { policz, type Raport } from './core/wynik.ts';
import type { Kategoria, Modul } from './core/typy.ts';
import { bezpieczenstwo } from './moduly/bezpieczenstwo.ts';
import { seo } from './moduly/seo.ts';
import { ai } from './moduly/ai.ts';
import { lokalne } from './moduly/lokalne.ts';
import { trackery } from './moduly/trackery.ts';
import { dostepnosc } from './moduly/dostepnosc.ts';
import { wydajnosc } from './moduly/wydajnosc.ts';
import { przebiegPrzegladarki } from './core/przegladarka.ts';
import { pobierzPsi } from './core/psi.ts';
import { zbierzCms } from './core/cms.ts';
import { technologia } from './moduly/technologia.ts';
import { zbierzSklep } from './core/sklep.ts';
import { sklep } from './moduly/sklep.ts';

const MODULY: Modul[] = [seo, wydajnosc, ai, bezpieczenstwo, technologia, trackery, lokalne, dostepnosc, sklep];
export const KATEGORIE: Kategoria[] = ['szybkosc_seo', 'ai', 'bezpieczenstwo', 'lokalne', 'dostepnosc', 'sklep'];

/** Pełny skan domeny (już znormalizowanej). Postęp raportowany po każdym etapie. */
export async function skanuj(domena: string, postep: (etap: string) => void = () => {}): Promise<Raport> {
  postep('pobieranie');
  const k = await zbierzKontekst(domena);
  const $ = k.strona && k.strona.status < 400 && /html/i.test(k.strona.naglowki['content-type'] ?? 'text/html') ? cheerio.load(k.strona.cialo) : null;
  if (k.strona && k.strona.status < 400) {
    postep('przegladarka');
    const [pr, psi] = await Promise.all([przebiegPrzegladarki(k.strona.url), pobierzPsi(k.strona.url), (async () => {
      // Sklep potrzebuje wyniku rozpoznania platformy, więc idzie po CMS (równolegle z przeglądarką i PSI).
      k.cms = await zbierzCms(k, $).catch(() => undefined);
      k.sklep = await zbierzSklep(k, $).catch(() => undefined);
    })()]);
    k.przegladarka = pr; k.psi = psi;
  }
  const sprawdzenia = MODULY.flatMap((m) => { postep(m.name); return m(k, $); });
  const r = policz(domena, sprawdzenia, KATEGORIE);
  if (k.cms?.platformy.length) {
    const wpW = k.cms.wordpress?.wersja;
    r.technologia = k.cms.platformy.map((p) => p === 'WordPress' && wpW ? `WordPress ${wpW}` : p === 'PHP' && k.cms?.php ? `PHP ${k.cms.php.wersja}` : p);
  }
  // Bez treści strony wynik ogólny byłby mylący (liczyłby się tylko DNS i certyfikat), więc go nie podajemy.
  if (k.bladStrony) { r.uwagi.push(`Nie udało się pobrać strony: ${k.bladStrony}`); r.wynik = null; }
  else if (k.strona && [401, 403, 429, 503].includes(k.strona.status)) { r.uwagi.push(`Strona zablokowała nasze sprawdzenie (kod ${k.strona.status}). Pokazujemy tylko to, co da się sprawdzić z zewnątrz: DNS, certyfikat, robots.txt.`); r.wynik = null; }
  return r;
}
