// Takes back what one submission left behind: the captured login, the record of
// the fields it sent and the alias made for it.
import type { DiscardPendingCredentialResponse, PendingCredential } from '../../../shared/messages';
import type { CanonicalOrigin } from '../../../shared/origin';
import { forgetNewAlias } from '../../alias/newAliases';
import { disableSiteAlias } from '../../alias/storage';
import { log } from '../../logging/handler';
import { removeSubmission } from '../../policy/submissions';
import { getCachedUnlockKey } from '../storage';
import { isSavedAccount } from './isSavedAccount';
import { clearPendingCredential, setPendingCredential } from './pendingCapture';

export async function discardPending(
  origin: CanonicalOrigin,
  pending: PendingCredential,
): Promise<DiscardPendingCredentialResponse> {
  const alias = pending.alias && !(await isSavedAccount(origin, pending.identifier));
  const removed =
    pending.submittedAt === undefined || (await removeSubmission(origin, pending.submittedAt));
  // Disabling the alias needs the vault too.
  const aliasWaits = alias && !pending.sentLocked && !(await getCachedUnlockKey());
  if (!removed || aliasWaits) {
    // Kept, to be discarded again once the vault is unlocked.
    await setPendingCredential(origin, { ...pending, discardAsked: true });
    return { locked: true };
  }
  await clearPendingCredential(origin);
  if (!alias) return {};
  await forgetNewAlias(origin);
  try {
    await disableSiteAlias(origin);
    return {};
  } catch (err) {
    log('debug', 'Identity Firewall: could not disable a discarded alias', err);
    return { aliasKept: true };
  }
}
