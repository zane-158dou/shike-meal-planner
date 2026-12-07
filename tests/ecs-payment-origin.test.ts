import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isPaymentOriginAllowed } from '../lib/payment-service.ts';

test('public sandbox is constrained to the independent beta binding', () => {
  assert.equal(isPaymentOriginAllowed('sandbox', 'http://127.0.0.1:3000', ''), true);
  assert.equal(isPaymentOriginAllowed('sandbox', 'https://beta.meal-shike.website', ''), false);
  assert.equal(isPaymentOriginAllowed('sandbox', 'https://beta.meal-shike.website', 'https://beta.meal-shike.website'), true);
  assert.equal(isPaymentOriginAllowed('sandbox', 'https://meal-shike.website', 'https://meal-shike.website'), false);
  assert.equal(isPaymentOriginAllowed('sandbox', 'https://beta.meal-shike.website/return', 'https://beta.meal-shike.website'), false);
  assert.equal(isPaymentOriginAllowed('production', 'https://meal-shike.website', ''), true);
  assert.equal(isPaymentOriginAllowed('production', 'https://beta.meal-shike.website', 'https://beta.meal-shike.website'), false);
});
