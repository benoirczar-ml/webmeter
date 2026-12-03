import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ipDozwolone, pobierz, BladSieci } from '../src/core/siec.ts';
import { normalizujDomene, BladAdresu } from '../src/core/adres.ts';

test('blokuje adresy prywatne, lokalne i metadane chmury', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0',
    '::1', '::', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '::ffff:169.254.169.254', '64:ff9b::10.0.0.1', '2001:db8::1']) {
    assert.equal(ipDozwolone(ip), false, ip);
  }
});

test('przepuszcza zwykłe adresy publiczne', () => {
  for (const ip of ['57.131.137.93', '1.1.1.1', '2001:41d0:1::1', '::ffff:8.8.8.8']) assert.equal(ipDozwolone(ip), true, ip);
});

test('normalizuje domeny i odrzuca złe wejście', () => {
  assert.equal(normalizujDomene('https://www.Sklep.PL/oferta?x=1'), 'www.sklep.pl');
  assert.equal(normalizujDomene('  żółw.pl '), 'xn--w-uga1v8h.pl');
  for (const z of ['127.0.0.1', 'http://[::1]/', 'localhost', 'intranet', 'https://a.pl:8080', 'ftp://a.pl', 'http://user:pass@a.pl', 'router.lan']) {
    assert.throws(() => normalizujDomene(z), BladAdresu, z);
  }
});

test('nie łączy się z domeną wskazującą na 127.0.0.1 (localtest.me)', async () => {
  await assert.rejects(pobierz('http://localtest.me/'), BladSieci);
});

test('nie łączy się z IP prywatnym ani niestandardowym portem', async () => {
  await assert.rejects(pobierz('http://169.254.169.254/latest/meta-data/'), BladSieci);
  await assert.rejects(pobierz('http://example.com:8080/'), BladSieci);
});
