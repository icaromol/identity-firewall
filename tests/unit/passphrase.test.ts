import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { handleRuntimeMessage } from '../../background/router/dispatch';
import { setAppSettings } from '../../background/settings/storage';
import { hintHoldsPassphrase, readPassphraseHint } from '../../shared/passphraseHint';
import { passphraseScore } from '../../shared/passwordStrength';

const PASSPHRASE = 'correct horse battery staple';

async function create(hint?: string): Promise<{ ok: boolean }> {
  return new Promise((resolve) => {
    handleRuntimeMessage(
      { type: 'CREATE_ROOT_IDENTITY', payload: { passphrase: PASSPHRASE, hint } },
      { id: fakeBrowser.runtime.id },
      resolve as never,
    );
  });
}

describe('the passphrase hint', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    await setAppSettings({ consentAccepted: true });
  });

  it('finds the passphrase in a hint whatever its case or spacing', () => {
    expect(hintHoldsPassphrase('it is CorrectHorseBatteryStaple!', PASSPHRASE)).toBe(true);
    expect(hintHoldsPassphrase('the comic about horses', PASSPHRASE)).toBe(false);
  });

  it('keeps a hint given with a new vault', async () => {
    expect((await create('the comic')).ok).toBe(true);
    expect(await readPassphraseHint()).toBe('the comic');
  });

  it('refuses a hint holding the passphrase, and creates nothing', async () => {
    expect((await create(`${PASSPHRASE}!`)).ok).toBe(false);
    expect(await readPassphraseHint()).toBe('');
    expect((await fakeBrowser.storage.local.get(null)).if_vault_index_v1).toBeUndefined();
  });

  it('scores a common passphrase below a random one', async () => {
    expect(await passphraseScore('password1234')).toBeLessThan(2);
    expect(await passphraseScore('senha123456789')).toBeLessThan(2);
    expect(await passphraseScore('vK9#qz!Lm2$wTr8&xPa')).toBe(4);
  });
});

describe('a passphrase followed by a combining mark', () => {
  it('is still found in the hint', () => {
    expect(hintHoldsPassphrase('abcdefghijke\u0301', 'abcdefghijke')).toBe(true);
  });
});
