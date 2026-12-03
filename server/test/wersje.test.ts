import { test } from 'node:test';
import assert from 'node:assert/strict';
import { porownaj } from '../src/core/cms.ts';
import { wZakresie, type Zakres } from '../src/core/podatnosci.ts';

test('porownaj wersje numerycznie, nie tekstowo', () => {
  assert.ok(porownaj('1.10', '1.9') > 0);
  assert.ok(porownaj('6.8', '6.8.0') === 0);
  assert.ok(porownaj('11.3.0', '11.3.1') < 0);
  assert.ok(porownaj('2.0.0-beta', '2.0.0') === 0);
});

test('zakresy podatnosci: granice wlacznie i wylacznie, gwiazdka', () => {
  const z = (od: string, odW: boolean, doo: string, doW: boolean): Zakres => [od, odW, doo, doW, 't', 'https://x'];
  assert.equal(wZakresie('1.2.3', z('*', true, '1.2.3', true)), true);
  assert.equal(wZakresie('1.2.3', z('*', true, '1.2.3', false)), false);
  assert.equal(wZakresie('1.2.4', z('*', true, '1.2.3', true)), false);
  assert.equal(wZakresie('1.0.0', z('1.0.0', false, '2.0', true)), false);
  assert.equal(wZakresie('1.5', z('1.0.0', true, '*', true)), true);
  assert.equal(wZakresie('0.9', z('1.0.0', true, '*', true)), false);
});
