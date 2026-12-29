// An alias the extension has just made, kept in session memory so that
// discarding the sign-up it was made for can turn it off again.
import { browser } from 'wxt/browser';
import type { CanonicalOrigin } from '../../shared/origin';
import { createSerialQueue } from '../vault/serialQueue';

const KEY = 'if_new_aliases_v1';
// A sign-up sent later than this is not the one the alias was made for.
export const NEW_ALIAS_TTL_MS = 10 * 60_000;

type NewAliases = Record<string, { email: string; at: number }>;

// One queue for both writers of the key.
const enqueue = createSerialQueue();

async function read(): Promise<NewAliases> {
  const stored = await browser.storage.session.get(KEY);
  return (stored[KEY] as NewAliases | undefined) ?? {};
}

export function rememberNewAlias(origin: CanonicalOrigin, email: string): Promise<void> {
  return enqueue(async () => {
    await browser.storage.session.set({
      [KEY]: { ...(await read()), [origin]: { email, at: Date.now() } },
    });
  });
}

/** Whether one of the submitted values is the alias just made for this site. */
export async function isNewAlias(origin: CanonicalOrigin, values: string[]): Promise<boolean> {
  const made = (await read())[origin];
  return !!made && Date.now() - made.at < NEW_ALIAS_TTL_MS && values.includes(made.email);
}

export function forgetNewAlias(origin: CanonicalOrigin): Promise<void> {
  return enqueue(async () => {
    const { [origin]: _forgotten, ...rest } = await read();
    await browser.storage.session.set({ [KEY]: rest });
  });
}
