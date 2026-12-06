// Unit tests that need no database.
process.env.NODE_ENV = 'test';
const { parseDate } = require('../src/services/mandi');
const { haversineM, approx } = require('../src/utils/http');
const { ORDER_RULES } = require('../src/config/constants');

test('TC-UNIT-01 parses data.gov.in arrival dates', () => {
  expect(parseDate('27/11/2026').toISOString()).toBe('2026-11-27T00:00:00.000Z');
  expect(parseDate('bad')).toBeNull();
});

test('TC-UNIT-02 haversine distance Bennett University -> Dadri is about 11.8 km', () => {
  const km = haversineM([77.5843, 28.4507], [77.553, 28.553]) / 1000;
  expect(km).toBeGreaterThan(11.5);
  expect(km).toBeLessThan(12.2);
});

test('TC-UNIT-03 public coordinates are rounded to about 1 km', () => {
  expect(approx([77.53149, 28.44271])).toEqual([77.53, 28.44]);
});

test('TC-UNIT-04 only the farmer may accept, only the buyer may confirm', () => {
  expect(ORDER_RULES.accept.role).toBe('farmer');
  expect(ORDER_RULES.complete.role).toBe('buyer');
  expect(ORDER_RULES.accept.from).not.toContain('accepted');
});
