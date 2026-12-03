import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { przebiegPrzegladarki, zamknijPrzegladarke } from '../src/core/przegladarka.ts';

const chrome = process.env.CHROME_PATH || '/usr/bin/google-chrome';
after(() => zamknijPrzegladarke());

test('przeglądarka nie wchodzi na adres prowadzący do 127.0.0.1', { skip: !existsSync(chrome) && 'brak Chrome' }, async () => {
  const r = await przebiegPrzegladarki('http://localtest.me/', 10_000);
  assert.ok(r.blad, 'oczekiwany błąd wczytania');
  assert.equal(r.axe, undefined);
});
