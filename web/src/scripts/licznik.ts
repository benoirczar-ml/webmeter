// Anonimowy licznik wejść: wysyła tylko adres podstrony i adres strony, z której przyszedł odwiedzający.
// Serwer zapisuje z tego wyłącznie domenę źródła i zbiorczą liczbę na dzień. Nic nie zapisujemy w przeglądarce.
// Gdy przeglądarka wysyła sygnał „nie śledź” (GPC albo DNT), nie wysyłamy nawet tego.
const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
if (!nav.globalPrivacyControl && nav.doNotTrack !== '1' && typeof nav.sendBeacon === 'function') {
  const dane = JSON.stringify({ p: location.pathname, r: document.referrer || '' });
  nav.sendBeacon('/api/s', new Blob([dane], { type: 'application/json' }));
}
