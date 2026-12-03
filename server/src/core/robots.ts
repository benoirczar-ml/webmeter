export interface GrupaRobots { agenci: string[]; disallow: string[]; allow: string[] }

export function parsujRobots(tekst: string): GrupaRobots[] {
  const grupy: GrupaRobots[] = [];
  let biezaca: GrupaRobots | null = null; let poRegule = false;
  for (const surowa of tekst.split(/\r?\n/)) {
    const linia = surowa.replace(/#.*/, '').trim();
    const m = linia.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const pole = m[1].toLowerCase(); const wartosc = m[2].trim();
    if (pole === 'user-agent') {
      if (!biezaca || poRegule) { biezaca = { agenci: [], disallow: [], allow: [] }; grupy.push(biezaca); poRegule = false; }
      biezaca.agenci.push(wartosc.toLowerCase());
    } else if (biezaca && (pole === 'disallow' || pole === 'allow')) {
      poRegule = true;
      if (wartosc) biezaca[pole].push(wartosc);
    }
  }
  return grupy;
}

/** Czy dany robot ma zablokowaną całą stronę (Disallow: / bez Allow: /). Grupa konkretnego robota ma pierwszeństwo przed *. */
export function blokujeCalosc(grupy: GrupaRobots[], ua: string): boolean {
  const u = ua.toLowerCase();
  const g = grupy.find((x) => x.agenci.includes(u)) ?? grupy.find((x) => x.agenci.includes('*'));
  if (!g) return false;
  return g.disallow.includes('/') && !g.allow.includes('/');
}
