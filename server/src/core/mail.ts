// Wysyłka przez Brevo (domena webmeter.pl zweryfikowana, DKIM + DMARC).
const NADAWCA = { name: 'WebMeter', email: 'raport@webmeter.pl' };
export const ADRES_STRONY = process.env.ADRES_STRONY ?? 'https://webmeter.pl';

// Stopka każdego maila: kto wysyła, po co, gdzie są informacje o danych; link wypisania, gdy jest zgoda marketingowa.
function stopka(wypisz?: string | null): { tekst: string; html: string } {
  const pol = `${ADRES_STRONY}/polityka-prywatnosci`;
  const wyp = wypisz ? `${ADRES_STRONY}/wypisz?t=${encodeURIComponent(wypisz)}` : '';
  return {
    tekst: `\n--\nWebMeter (webmeter.pl), Jarosław Kata, kontakt@webmeter.pl\nInformacje o danych: ${pol}\n${wyp ? `Wycofanie zgody na wiadomości: ${wyp}\n` : ''}`,
    html: `<p style="margin:24px 0 0;font-size:12px;line-height:1.5;color:#7D8794">WebMeter (webmeter.pl), Jarosław Kata, <a href="mailto:kontakt@webmeter.pl" style="color:#A7B1BD">kontakt@webmeter.pl</a>. <a href="${esc(pol)}" style="color:#A7B1BD">Informacje o danych</a>.${wyp ? ` <a href="${esc(wyp)}" style="color:#A7B1BD">Wycofaj zgodę na wiadomości</a>.` : ''}</p>`,
  };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export async function wyslij(do_: string, temat: string, tekst: string, html: string): Promise<void> {
  const klucz = process.env.BREVO_API_KEY;
  if (!klucz) throw new Error('Brak BREVO_API_KEY');
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': klucz, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: NADAWCA, replyTo: { email: 'kontakt@webmeter.pl', name: 'WebMeter' }, to: [{ email: do_ }], subject: temat, textContent: tekst, htmlContent: html, tags: ['raport'] }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new Error(`Brevo ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

export async function wyslijRaport(email: string, domena: string, wynik: number | null, token: string, wypisz?: string | null): Promise<void> {
  const st = stopka(wypisz);
  const link = `${ADRES_STRONY}/raport?t=${encodeURIComponent(token)}`;
  const ocena = wynik === null ? 'nie udało się wyliczyć pełnego wyniku' : `wynik ${wynik}/100`;
  const temat = `Raport WebMeter: ${domena} (${wynik === null ? 'niepełny' : `${wynik}/100`})`;
  const tekst = `Twój raport dla ${domena} jest gotowy: ${ocena}.\n\nOtwórz raport: ${link}\n\nLink jest ważny 30 dni. Dostajesz tę wiadomość, bo zleciłeś audyt strony na webmeter.pl.\n${st.tekst}`;
  const html = `<!doctype html><html lang="pl"><body style="margin:0;background:#0B0F14;color:#E8EDF2;font-family:Arial,sans-serif">
<div style="max-width:560px;margin:0 auto;padding:32px 24px">
<p style="margin:0 0 24px;font-weight:bold;font-size:20px;color:#fff">WebMeter</p>
<p style="margin:0 0 8px;font-size:16px">Raport dla <strong style="color:#fff">${esc(domena)}</strong> jest gotowy:</p>
<p style="margin:0 0 24px;font-size:28px;font-weight:bold;color:#3DDC97">${esc(wynik === null ? 'wynik niepełny' : `${wynik}/100`)}</p>
<p style="margin:0 0 32px"><a href="${esc(link)}" style="display:inline-block;background:#3DDC97;color:#06120C;text-decoration:none;font-weight:bold;padding:14px 24px;border-radius:8px">Otwórz raport</a></p>
<p style="margin:0;font-size:13px;color:#A7B1BD">Link jest ważny 30 dni. Dostajesz tę wiadomość, bo zleciłeś audyt strony na webmeter.pl.</p>
${st.html}
</div></body></html>`;
  await wyslij(email, temat, tekst, html);
}

export async function wyslijBlad(email: string, domena: string, powod: string, wypisz?: string | null): Promise<void> {
  const st = stopka(wypisz);
  const temat = `WebMeter: nie udało się sprawdzić ${domena}`;
  const tekst = `Nie udało się wykonać audytu ${domena}.\nPowód: ${powod}\n\nMożesz spróbować ponownie za kilka minut na ${ADRES_STRONY}.\n${st.tekst}`;
  await wyslij(email, temat, tekst, `<p>Nie udało się wykonać audytu <strong>${esc(domena)}</strong>.</p><p>Powód: ${esc(powod)}</p><p>Możesz spróbować ponownie za kilka minut na <a href="${esc(ADRES_STRONY)}">webmeter.pl</a>.</p>${st.html}`);
}
