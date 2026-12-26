// The vault-unlock ceremony: unlockVault (verify an UnlockInput, cache the
// data key only on success), lockVault (clear the cache), and requireUnlocked
// (the guard every M4+ handler that needs decrypted content calls first).
// Never touches browser.storage.* directly itself.

import type { UnlockInput } from '../../shared/messages';
import type { VaultIndex } from '../../shared/vault-schema';
import { generateAesGcmKeyFromBits } from './crypto';
import { unwrapDataKey } from './keyring';
import {
  clearCachedUnlockKey,
  decryptVaultIndexWithKey,
  readVaultIndex,
  setCachedUnlockKey,
} from './storage';

export async function unlockVault(input: UnlockInput): Promise<VaultIndex> {
  const dataKey = await unwrapDataKey(input);
  const key = await generateAesGcmKeyFromBits(dataKey);
  // Verify correctness BEFORE caching anything -- a key that doesn't open the
  // index must never pollute the session cache.
  const index = await decryptVaultIndexWithKey(key);
  await setCachedUnlockKey(dataKey);
  return index;
}

export async function lockVault(): Promise<void> {
  await clearCachedUnlockKey();
}

// An alias, not a reimplementation -- requireUnlocked and storage.ts's own
// readVaultIndex are the exact same "get cached key, throw VaultLockedError
// if absent, decrypt" guard, now against the index tier.
export const requireUnlocked = readVaultIndex;
