// Stamping many items at once ends like stamping them one by one.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { stamp, stampAll } from '../../../../background/vault/stamps';
import type { VaultIndex } from '../../../../shared/vault-schema';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function deterministicIds(): void {
  let next = 0;
  vi.spyOn(crypto, 'randomUUID').mockImplementation(() => `0-0-0-0-${next++}`);
}

describe('stampAll', () => {
  it('leaves the index as stamping each item in turn', () => {
    vi.useFakeTimers({ now: 1_000 });
    const index = {
      stamps: {
        live: { at: 10, id: 'live-id' },
        deleted: { at: 20, deleted: true, id: 'deleted-id' },
        unnamed: { at: 30 },
        ahead: { at: 5_000, id: 'ahead-id' },
        untouched: { at: 40, id: 'untouched-id' },
      },
      dismissed: ['live@old'],
    } as unknown as VaultIndex;
    const keys = ['live', 'deleted', 'unnamed', 'ahead', 'new', 'new'];
    const original = structuredClone(index);

    deterministicIds();
    const oneByOne = keys.reduce((next, key) => stamp(next, key), index);
    deterministicIds();
    const together = stampAll(index, keys);

    expect(together).toEqual(oneByOne);
    expect(index).toEqual(original);
  });

  it('returns the same index when there is nothing to stamp', () => {
    const index = {} as VaultIndex;

    expect(stampAll(index, [])).toBe(index);
  });
});
