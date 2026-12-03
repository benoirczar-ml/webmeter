import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nipPoprawny } from '../src/core/sklep.ts';

test('NIP: suma kontrolna', () => {
  assert.equal(nipPoprawny('526-000-12-46'), true);   // przykładowy poprawny numer
  assert.equal(nipPoprawny('5260001247'), false);     // zła cyfra kontrolna
  assert.equal(nipPoprawny('0000000000'), false);     // same zera
  assert.equal(nipPoprawny('123'), false);
});

import { nazwaZgodna } from '../src/narzedzia.ts';
test('nazwa z rejestru VAT a tekst strony', () => {
  assert.equal(nazwaZgodna('KAWOWE CUDA SPÓŁKA Z OGRANICZONĄ ODPOWIEDZIALNOŚCIĄ', 'Sklep prowadzi Kawowe Cuda sp. z o.o., ul. Prosta 1'), true);
  assert.equal(nazwaZgodna('JAN KOWALSKI PHU KOWALEX', 'Właściciel: Jan Kowalski, Kowalex'), true);
  assert.equal(nazwaZgodna('ZUPEŁNIE INNA FIRMA SPÓŁKA AKCYJNA', 'Sklep z butami Butex, NIP 123'), false);
});
