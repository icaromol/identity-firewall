import { browser } from 'wxt/browser';

// The only thing about the passphrase that is stored unencrypted, because it
// has to be read while the vault is locked.
export const PASSPHRASE_HINT_KEY = 'if_passphrase_hint_v1';
export const MAX_HINT_LENGTH = 100;

// Case, spacing and look-alike forms do not hide the passphrase.
const flat = (text: string) => text.normalize('NFKC').toLowerCase().replace(/\s+/g, '');

export function hintHoldsPassphrase(hint: string, passphrase: string): boolean {
  // Literal too: NFKC joins a last letter with a combining mark typed after it.
  return hint.includes(passphrase) || flat(hint).includes(flat(passphrase));
}

export async function writePassphraseHint(hint: string | undefined): Promise<void> {
  const text = hint?.trim();
  if (text) await browser.storage.local.set({ [PASSPHRASE_HINT_KEY]: text });
  else await browser.storage.local.remove(PASSPHRASE_HINT_KEY);
}

export async function readPassphraseHint(): Promise<string> {
  const stored = await browser.storage.local.get(PASSPHRASE_HINT_KEY);
  const hint = stored[PASSPHRASE_HINT_KEY];
  return typeof hint === 'string' ? hint : '';
}
