import { isIP } from 'node:net';

export class BladAdresu extends Error {}

/**
 * Z tego, co wpisał użytkownik („https://www.Sklep.pl/oferta”, „sklep.pl”), robi nazwę hosta
 * w punycode, małymi literami. Odrzuca IP, localhost, nazwy bez kropki, porty, dane logowania.
 */
export function normalizujDomene(wejscie: string): string {
  let s = wejscie.trim();
  if (!s) throw new BladAdresu('Podaj adres strony.');
  if (s.length > 300) throw new BladAdresu('Adres jest za długi.');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'https://' + s;
  let u: URL;
  try { u = new URL(s); } catch { throw new BladAdresu('To nie wygląda na adres strony.'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new BladAdresu('Obsługujemy tylko adresy http i https.');
  if (u.username || u.password) throw new BladAdresu('Adres nie może zawierać loginu ani hasła.');
  if (u.port) throw new BladAdresu('Sprawdzamy strony na standardowych portach (bez :port w adresie).');
  const host = u.hostname.replace(/\.$/, '').toLowerCase();
  if (isIP(host.replace(/^\[|\]$/g, ''))) throw new BladAdresu('Podaj nazwę domeny, nie adres IP.');
  if (!host.includes('.')) throw new BladAdresu('Podaj pełną nazwę domeny, np. twojastrona.pl.');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.lan') || host.endsWith('.home.arpa')) {
    throw new BladAdresu('Tej domeny nie da się sprawdzić z internetu.');
  }
  if (!/^[a-z0-9.-]+$/.test(host) || host.split('.').some((l) => !l || l.length > 63 || l.startsWith('-') || l.endsWith('-'))) {
    throw new BladAdresu('Nazwa domeny jest niepoprawna.');
  }
  return host;
}
