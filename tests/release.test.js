import test from 'node:test';
import assert from 'node:assert/strict';
import { current, expected } from '../tools/stamp.js';

test('release: sw.js is stamped, so installed apps get this version', () => {
  assert.equal(current(), expected(), 'App files changed: run "npm run stamp"');
});
