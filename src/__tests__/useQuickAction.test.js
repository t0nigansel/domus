import { createElement } from 'react';
import { act, renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it } from 'vitest';
import { useQuickAction } from '../hooks/useQuickAction';

it('opens an explicitly requested add form and keeps it closed after dismissal', () => {
  const wrapper = ({ children }) => createElement(MemoryRouter, {
    initialEntries: [{ pathname: '/costs', state: { openAdd: true } }],
  }, children);
  const { result, rerender } = renderHook(() => useQuickAction(), { wrapper });
  expect(result.current[0]).toBe(true);
  act(() => result.current[1](false));
  rerender();
  expect(result.current[0]).toBe(false);
});
