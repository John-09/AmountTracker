import { act, renderHook, waitFor } from '@testing-library/react-native';

import { useAsyncData } from '@/hooks/use-async-data';

test('a slower previous filter request cannot overwrite newer results', async () => {
  let resolveOld!: (value: number) => void;
  const oldRequest = new Promise<number>((resolve) => { resolveOld = resolve; });
  const oldLoader = jest.fn(() => oldRequest);
  const { result, rerender } = await renderHook(
    ({ loader, key }: { loader: () => Promise<number>; key: string }) => useAsyncData(loader, 0, key),
    { initialProps: { loader: oldLoader, key: 'old-filter' } },
  );
  await waitFor(() => expect(oldLoader).toHaveBeenCalled());
  await rerender({ loader: async () => 200, key: 'new-filter' });
  await waitFor(() => expect(result.current.data).toBe(200));
  await act(async () => { resolveOld(100); });
  expect(result.current.data).toBe(200);
  expect(result.current.loading).toBe(false);
});

test('a rejected older request cannot replace a successful current filter with an error', async () => {
  let rejectOld!: (error: Error) => void;
  const oldRequest = new Promise<number>((_, reject) => { rejectOld = reject; });
  const oldLoader = jest.fn(() => oldRequest);
  const { result, rerender } = await renderHook(
    ({ loader, key }: { loader: () => Promise<number>; key: string }) => useAsyncData(loader, 0, key),
    { initialProps: { loader: oldLoader, key: 'old' } },
  );
  await waitFor(() => expect(oldLoader).toHaveBeenCalled());
  await rerender({ loader: async () => 300, key: 'new' });
  await waitFor(() => expect(result.current.data).toBe(300));
  await act(async () => { rejectOld(new Error('Old request failed')); });
  expect(result.current.error).toBeNull();
  expect(result.current.data).toBe(300);
});
