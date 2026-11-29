// @vitest-environment node
import { expect, it } from 'vitest';
import { testRunSucceeded } from './index.js';

it('fails the command if any enabled agent fails, including API tests', () => {
  const results = Object.fromEntries(['linter', 'unittest', 'apitest', 'e2e'].map(agent => [agent, { success: true }]));
  expect(testRunSucceeded(results)).toBe(true);
  for (const agent of Object.keys(results)) {
    expect(testRunSucceeded({ ...results, [agent]: { success: false } })).toBe(false);
  }
  expect(testRunSucceeded({ linter: null, unittest: { success: true } })).toBe(true);
});
