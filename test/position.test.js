import assert from 'node:assert/strict';
import test from 'node:test';
import { parseScreenshotName } from '../src/server/position.js';

const at = (quaternion) => parseScreenshotName(`2026-06-29[21-03]_1.00, 2.00, 3.00_${quaternion}_17.46 (0).png`);

test('reads coordinates from a real screenshot name', () => {
  const p = parseScreenshotName('2026-06-29[21-03]_255.48, 2.51, -86.50_0.02925, 0.91889, -0.06964, 0.38723_17.46 (0).png');
  assert.equal(p.x, 255.48);
  assert.equal(p.y, 2.51);
  assert.equal(p.z, -86.5);
});

test('converts the quaternion to a compass-style yaw', () => {
  assert.equal(Math.round(at('0.00000, 0.00000, 0.00000, 1.00000').yaw), 0);
  assert.equal(Math.round(at('0.00000, 0.70711, 0.00000, 0.70711').yaw), 90);
  assert.equal(Math.round(at('0.00000, -0.70711, 0.00000, 0.70711').yaw), -90);
});

test('ignores menu screenshots and unrelated files', () => {
  assert.equal(parseScreenshotName('2026-06-29[21-03] (0).png'), null);
  assert.equal(parseScreenshotName('holiday.png'), null);
});
