// Google PageSpeed Insights API: Lighthouse (pomiar laboratoryjny) + CrUX (dane od prawdziwych użytkowników).
export interface WynikPsi {
  blad?: string;
  wydajnosc?: number;
  lab: { lcpMs?: number; cls?: number; tbtMs?: number };
  pole?: { lcpMs?: number; cls?: number; inpMs?: number; ocena?: string; zrodlo: 'strona' | 'domena' };
}

export async function pobierzPsi(url: string, strategia: 'mobile' | 'desktop' = 'mobile'): Promise<WynikPsi> {
  const klucz = process.env.PSI_API_KEY;
  if (!klucz) return { blad: 'Brak klucza PSI_API_KEY', lab: {} };
  const api = new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
  api.searchParams.set('url', url); api.searchParams.set('strategy', strategia);
  api.searchParams.set('category', 'performance'); api.searchParams.set('locale', 'pl'); api.searchParams.set('key', klucz);
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 70_000);
  try {
    const r = await fetch(api, { signal: ctrl.signal });
    const d = await r.json() as any;
    if (d.error) return { blad: `PSI: ${d.error.message}`, lab: {} };
    const a = d.lighthouseResult?.audits ?? {};
    const wynik: WynikPsi = {
      wydajnosc: Math.round((d.lighthouseResult?.categories?.performance?.score ?? 0) * 100),
      lab: { lcpMs: a['largest-contentful-paint']?.numericValue, cls: a['cumulative-layout-shift']?.numericValue, tbtMs: a['total-blocking-time']?.numericValue },
    };
    const pole = d.loadingExperience?.metrics ? d.loadingExperience : d.originLoadingExperience?.metrics ? d.originLoadingExperience : null;
    if (pole) {
      const m = pole.metrics;
      wynik.pole = {
        lcpMs: m.LARGEST_CONTENTFUL_PAINT_MS?.percentile, cls: m.CUMULATIVE_LAYOUT_SHIFT_SCORE ? m.CUMULATIVE_LAYOUT_SHIFT_SCORE.percentile / 100 : undefined,
        inpMs: m.INTERACTION_TO_NEXT_PAINT?.percentile, ocena: pole.overall_category, zrodlo: pole === d.loadingExperience ? 'strona' : 'domena',
      };
    }
    return wynik;
  } catch (e) {
    return { blad: (e as Error).name === 'AbortError' ? 'PSI nie odpowiedziało w czasie' : `PSI: ${(e as Error).message}`, lab: {} };
  } finally { clearTimeout(t); }
}
