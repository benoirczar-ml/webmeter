import type { Modul } from '../core/typy.ts';
import { tworca, skroc } from './_pomoc.ts';

const s = tworca('bezpieczenstwo');

const TRACKERY: { nazwa: string; wzor: RegExp; reklamy?: boolean }[] = [
  { nazwa: 'Google Analytics', wzor: /google-analytics\.com\/(g\/)?collect|analytics\.google\.com\/g\/collect/ },
  { nazwa: 'Google Ads', wzor: /googleadservices\.com|googleads\.g\.doubleclick\.net|google\.com\/pagead|google\.com\/ccm\/collect/ },
  { nazwa: 'Meta Pixel', wzor: /facebook\.com\/tr[/?]|connect\.facebook\.net/ },
  { nazwa: 'TikTok Pixel', wzor: /analytics\.tiktok\.com/ },
  { nazwa: 'Hotjar', wzor: /\.hotjar\.(com|io)/ },
  { nazwa: 'Microsoft Clarity', wzor: /\.clarity\.ms/ },
  { nazwa: 'LinkedIn Insight', wzor: /px\.ads\.linkedin\.com|snap\.licdn\.com/ },
  { nazwa: 'Microsoft Ads', wzor: /bat\.bing\.com/ },
  { nazwa: 'Pinterest Tag', wzor: /ct\.pinterest\.com|s\.pinimg\.com\/ct/ },
  { nazwa: 'Yandex Metrica', wzor: /mc\.yandex\./ },
  // Serwowanie reklam bez zgody bywa legalne w trybie bez personalizacji, dlatego to tylko ostrzeżenie.
  { nazwa: 'Reklamy Google (DoubleClick)', wzor: /(securepubads\.g|ad|pagead2\.googlesyndication|stats\.g)\.doubleclick\.net|googlesyndication\.com/, reklamy: true },
];
const CIASTKA = /^(_ga|_ga_.*|_gid|_gat.*|_gcl_.*|_fbp|_fbc|_ttp|_tt_.*|_hj.*|_clck|_clsk|li_.*|_pin_unauth|_uet.*|IDE|MUID|_ym_.*)$/;

export const trackery: Modul = (k) => {
  const p = k.przegladarka;
  if (!p || p.blad && !p.zadania.length) return [s('trackery', 'Trackery uruchamiane przed zgodą (RODO)', 'nd', 3, `Nie udało się wczytać strony w przeglądarce${p?.blad ? `: ${skroc(p.blad, 100)}` : ''}`)];

  const wykryte = new Map<string, number>();
  let gaZgodaOdrzucona = 0; let gaZgodaBrak = 0;
  for (const z of p.zadania) {
    const t = TRACKERY.find((x) => x.wzor.test(z.url));
    if (!t) continue;
    if (t.nazwa === 'Google Analytics' || t.nazwa === 'Google Ads') {
      // Consent Mode: gcs=G1<reklamy><analityka>; 0 = zgoda odrzucona (pingi bez ciasteczek).
      const gcs = new URL(z.url).searchParams.get('gcs');
      if (gcs && /^G1.0$|^G10.$/.test(gcs)) { gaZgodaOdrzucona++; continue; }
      if (!gcs) gaZgodaBrak++;
    }
    wykryte.set(t.nazwa, (wykryte.get(t.nazwa) ?? 0) + 1);
  }
  const ciastka = [...new Set(p.ciasteczka.filter((c) => CIASTKA.test(c.nazwa)).map((c) => c.nazwa))];

  if (!wykryte.size && !ciastka.length) {
    return [s('trackery', 'Trackery uruchamiane przed zgodą (RODO)', 'ok', 3,
      gaZgodaOdrzucona ? `Google działa w trybie Consent Mode bez zgody (pingi bez ciasteczek: ${gaZgodaOdrzucona})` : 'Przed kliknięciem zgody nie wykryliśmy trackerów ani ich ciasteczek')];
  }
  const tylkoReklamy = !ciastka.length && [...wykryte.keys()].every((n) => TRACKERY.find((t) => t.nazwa === n)?.reklamy);
  const dowod = [
    wykryte.size ? `Uruchamiają się przed zgodą: ${[...wykryte.keys()].join(', ')}` : '',
    ciastka.length ? `Ciasteczka ustawione bez zgody: ${skroc(ciastka.join(', '), 120)}` : '',
  ].filter(Boolean).join('. ');
  if (tylkoReklamy) return [s('trackery', 'Trackery uruchamiane przed zgodą (RODO)', 'uwaga', 3, dowod,
    'Reklamy ładują się przed zgodą. Upewnij się, że do czasu zgody są wyświetlane bez personalizacji (npa) i bez ciasteczek.')];
  return [s('trackery', 'Trackery uruchamiane przed zgodą (RODO)', 'blad', 3, dowod,
    'Skrypty analityczne i reklamowe mogą ruszyć dopiero po zgodzie. Podepnij je pod baner zgód (CMP) albo włącz Google Consent Mode v2 z domyślną odmową.')];
};
