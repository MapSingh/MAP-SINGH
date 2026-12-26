import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOrbitalBars, UNIVERSE_STOP_ORDER, UNIVERSE_STOPS } from './universeStops';

test('universe stops include overview and 3 galaxies in order', () => {
  assert.deepEqual(UNIVERSE_STOP_ORDER, ['overview', 'earth', 'continents', 'mastery']);
  assert.equal(UNIVERSE_STOPS.length, 4);
  UNIVERSE_STOPS.forEach((s, idx) => {
    assert.equal(s.order, idx);
    assert.equal(s.id, UNIVERSE_STOP_ORDER[idx]);
  });
});

test('buildOrbitalBars returns curriculum silhouette when signed out', () => {
  const bars = buildOrbitalBars(undefined, 48);
  assert.equal(bars.length, 48);
  assert.ok(bars.some((b) => b.highlighted));
  assert.ok(bars.every((b) => b.height > 0 && b.height <= 1.5));
});

test('buildOrbitalBars highlights real recent attempt days when provided', () => {
  const now = Date.now();
  const bars = buildOrbitalBars([now, now - 86400000 * 2], 48);
  assert.equal(bars.length, 48);
  assert.equal(bars[47].highlighted, true);
  assert.equal(bars[45].highlighted, true);
  assert.equal(bars[46].highlighted, false);
});
