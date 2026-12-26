import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { useSavedLoginsStore } from '../../../stores/savedLogins.store';

describe('useSavedLoginsStore', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    fakeBrowser.reset();
    setActivePinia(createPinia());
  });

  const stale = { ok: true, data: [{ origin: 'https://a.example', kind: 'password' }] };

  it.each([
    ['list', (answer: Answer) => answer.resolve(stale)],
    ['handler error', (answer: Answer) => answer.resolve({ ok: false, error: 'boom' })],
    ['rejection', (answer: Answer) => answer.reject(new Error('boom'))],
  ])('ignores an out-of-order %s from an older fetch', async (_name, settle) => {
    const answers: Answer[] = [];
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockImplementation(
      (() =>
        new Promise((resolve, reject) => {
          answers.push({ resolve, reject });
        })) as never,
    );
    const store = useSavedLoginsStore();

    const older = store.fetchLogins();
    const newer = store.fetchLogins();
    answers[1]?.resolve({ ok: true, data: [] });
    await newer;
    settle(answers[0] as Answer);
    await older;

    expect(store.logins).toEqual([]);
    expect(store.error).toBeNull();
  });
});

interface Answer {
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
}
