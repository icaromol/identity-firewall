import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { handleIdleStateChanged } from '../../../background/settings/idleLock';
import { setCachedUnlockKey } from '../../../background/vault/storage';
import { onVaultLock } from '../../../shared/vaultLock';

describe('onVaultLock', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('fires when auto-lock removes the key, not when a key is cached', async () => {
    const locked = vi.fn();
    const stop = onVaultLock(locked);

    await setCachedUnlockKey(new Uint8Array(32));
    expect(locked).not.toHaveBeenCalled();

    await handleIdleStateChanged('locked');
    await vi.waitFor(() => expect(locked).toHaveBeenCalledTimes(1));
    stop();
  });
});
