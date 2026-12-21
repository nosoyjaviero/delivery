import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseUserDate } from './user-date';

test('parses ISO dates and millisecond timestamps', () => {
  const iso = '2026-12-18T12:00:00Z';
  assert.equal(parseUserDate(iso)?.toISOString(), iso.replace('Z', '.000Z'));
  assert.equal(parseUserDate(String(Date.parse(iso)))?.toISOString(), iso.replace('Z', '.000Z'));
});

test('does not render invalid or missing dates', () => {
  assert.equal(parseUserDate('invalid'), null);
  assert.equal(parseUserDate(''), null);
  assert.equal(parseUserDate(null), null);
});
