import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateShipping, resolveBookWeight } from './shipping.ts';

test('prefers a measured book weight', () => {
  assert.deepEqual(resolveBookWeight({ weightGrams: 315, pages: 200, binding: 'Paperback' }), {
    weightGrams: 315,
    estimated: false,
  });
});

test('estimates weight from page count and binding', () => {
  assert.deepEqual(resolveBookWeight({ pages: 101, binding: 'Paperback' }), {
    weightGrams: 152,
    estimated: true,
  });
  assert.deepEqual(resolveBookWeight({ pages: 101, binding: 'Hardcover' }), {
    weightGrams: 202,
    estimated: true,
  });
});

test('uses the temporary default for books without weight metadata', () => {
  const singleBook = calculateShipping([{ quantity: 1 }]);
  assert.equal(singleBook.bookWeight, 500);
  assert.equal(singleBook.totalWeight, 550);
  assert.equal(singleBook.cost, 70);

  const shipping = calculateShipping([{ quantity: 3 }]);
  assert.equal(shipping.bookWeight, 1500);
  assert.equal(shipping.totalWeight, 1550);
  assert.equal(shipping.cost, 85);
  assert.equal(shipping.estimatedBookCount, 3);
});

test('adds all item weights before selecting a domestic shipping tier', () => {
  const shipping = calculateShipping([
    { quantity: 1, weightGrams: 100 },
    { quantity: 2, weightGrams: 100 },
  ]);
  assert.equal(shipping.totalWeight, 350);
  assert.equal(shipping.cost, 50);
  assert.equal(shipping.estimatedBookCount, 0);
});
