// Google Search Console API przez konto usługi (tylko odczyt). Klucz JSON w .env jako GSC_KLUCZ (base64).
// Bez bibliotek Google: podpis JWT (RS256) z node:crypto i zwykły fetch.
import { createSign } from 'node:crypto';

interface Klucz { client_email: string; private_key: string }
let token: { wartosc: string; wygasa: number } | undefined;

function klucz(): Klucz | undefined {
  const b = process.env.GSC_KLUCZ;
  if (!b) return undefined;
  return JSON.parse(Buffer.from(b, 'base64').toString('utf8')) as Klucz;
}

export const gscDostepne = () => !!process.env.GSC_KLUCZ;

async function dostep(): Promise<string> {
  if (token && token.wygasa > Date.now() + 60_000) return token.wartosc;
  const k = klucz();
  if (!k) throw new Error('Brak GSC_KLUCZ w .env');
  const teraz = Math.floor(Date.now() / 1000);
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const tresc = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: k.client_email, scope: 'https://www.googleapis.com/auth/webmasters.readonly',
    aud: 'https://oauth2.googleapis.com/token', iat: teraz, exp: teraz + 3600,
  })}`;
  const podpis = createSign('RSA-SHA256').update(tresc).sign(k.private_key, 'base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', signal: AbortSignal.timeout(15_000),
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${tresc}.${podpis}` }),
  });
  const j = (await r.json()) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!j.access_token) throw new Error(`Token GSC: ${j.error_description ?? r.status}`);
  token = { wartosc: j.access_token, wygasa: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return token.wartosc;
}

export async function gsc<T>(sciezka: string, cialo?: unknown): Promise<T> {
  const url = sciezka.startsWith('https://') ? sciezka : `https://www.googleapis.com/webmasters/v3/${sciezka}`;
  const r = await fetch(url, {
    method: cialo ? 'POST' : 'GET', signal: AbortSignal.timeout(30_000),
    headers: { authorization: `Bearer ${await dostep()}`, ...(cialo ? { 'content-type': 'application/json' } : {}) },
    body: cialo ? JSON.stringify(cialo) : undefined,
  });
  if (!r.ok) throw new Error(`GSC ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return (await r.json()) as T;
}

/** Usługa w Search Console: preferujemy domenową (sc-domain:), inaczej adres https. */
export async function usluga(domena = 'webmeter.pl'): Promise<string> {
  const { siteEntry = [] } = await gsc<{ siteEntry?: { siteUrl: string; permissionLevel: string }[] }>('sites');
  const pasujace = siteEntry.filter((s) => s.siteUrl.includes(domena));
  const wybrana = pasujace.find((s) => s.siteUrl.startsWith('sc-domain:')) ?? pasujace[0];
  if (!wybrana) throw new Error(`Konto usługi nie ma dostępu do ${domena}. Dodaj je w Search Console: Ustawienia → Użytkownicy i uprawnienia.`);
  return wybrana.siteUrl;
}
