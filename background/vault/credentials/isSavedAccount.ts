import type { CanonicalOrigin } from '../../../shared/origin';
import { isAccount } from '../../../shared/vault-schema';
import { getCachedUnlockKey } from '../storage';
import { getCredentials } from './storage';

/** False while the vault is locked, when it cannot be told. */
export async function isSavedAccount(
  origin: CanonicalOrigin,
  username: string | null,
): Promise<boolean> {
  if (!(await getCachedUnlockKey())) return false;
  return (await getCredentials(origin)).some((c) => isAccount(c, 'password', username));
}
