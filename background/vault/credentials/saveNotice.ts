// What the save notice on the page asks and answers (ADR-037). The login stays
// in session memory until the notice or the popup decides. A content script
// only ever reaches the capture made in its own tab, and gets no value from it.
import type { Browser } from 'wxt/browser';
import type {
  GetSaveNoticeMessage,
  GetSaveNoticeResponse,
  ResolveSaveNoticeMessage,
  ResolveSaveNoticeResponse,
} from '../../../shared/messages';
import { isAccount } from '../../../shared/vault-schema';
import { forgetNewAlias } from '../../alias/newAliases';
import { updateBadgeForTab } from '../../badge';
import { log } from '../../logging/handler';
import { getCachedUnlockKey, vaultIndexExists } from '../storage';
import { discardPending } from './discardPending';
import { isSavedAccount } from './isSavedAccount';
import { clearPendingCredential, findPendingByTab, inCaptureOrder } from './pendingCapture';
import { getCredentials, saveCredential } from './storage';

// Past this, the capture waits for the popup only.
export const NOTICE_TTL_MS = 2 * 60_000;

type Context = { sender: Browser.runtime.MessageSender };

function topFrameTab(sender: Browser.runtime.MessageSender): number {
  const tabId = sender.tab?.id;
  if (tabId === undefined || sender.frameId !== 0) throw new Error('NOT_ALLOWED');
  return tabId;
}

// The notice follows the tab, which may show another site than the captured one.
const shownBy = (sender: Browser.runtime.MessageSender, captured: string) => sender.url ?? captured;

export async function handleGetSaveNotice(
  message: GetSaveNoticeMessage,
  ctx: Context,
): Promise<GetSaveNoticeResponse> {
  const tabId = topFrameTab(ctx.sender);
  return inCaptureOrder(async () => {
    const found = await findPendingByTab(tabId);
    if (!found) return null;
    const [origin, pending] = found;
    const onScreen = message.payload?.id === pending.capturedAt;
    if (!onScreen && Date.now() - pending.capturedAt > NOTICE_TTL_MS) return null;
    const notice = {
      id: pending.capturedAt,
      host: new URL(origin).host,
      alias: pending.alias === true,
      ...(pending.discardAsked && { held: true }),
    };
    if (!(await getCachedUnlockKey())) {
      // With no vault there is nothing to unlock, or to save into.
      return (await vaultIndexExists()) ? { ...notice, action: 'locked' as const } : null;
    }
    // Sent while locked, it may turn out to be what is already saved.
    const credentials = await getCredentials(origin);
    const same = credentials.some(
      (c) =>
        isAccount(c, 'password', pending.identifier) &&
        'password' in c &&
        c.password === pending.password,
    );
    // A waiting Discard still needs the capture.
    if (same && !pending.discardAsked) {
      await clearPendingCredential(origin);
      await updateBadgeForTab(tabId, shownBy(ctx.sender, origin));
      return null;
    }
    // A saved account's alias is not this sign-up's to turn off, so it is not announced.
    return (await isSavedAccount(origin, pending.identifier))
      ? { ...notice, alias: false, action: 'update' as const }
      : { ...notice, action: 'save' as const };
  });
}

export async function handleResolveSaveNotice(
  message: ResolveSaveNoticeMessage,
  ctx: Context,
): Promise<ResolveSaveNoticeResponse> {
  const tabId = topFrameTab(ctx.sender);
  const { id, decision, auto } = message.payload;
  return inCaptureOrder(async () => {
    const found = await findPendingByTab(tabId);
    if (!found || found[1].capturedAt !== id) return { done: false };
    const [origin, pending] = found;
    // A Discard is still waiting: only a press on Save may overrule it.
    if (auto && pending.discardAsked) return { done: false, held: true };
    // A saved password is only replaced by a press on Update.
    if (auto && decision === 'save' && (await isSavedAccount(origin, pending.identifier))) {
      return { done: false };
    }
    let result: ResolveSaveNoticeResponse = { done: true };
    if (decision === 'discard') {
      const discarded = await discardPending(origin, pending);
      result = { done: !discarded.locked, ...discarded };
    } else {
      await saveCredential(origin, {
        kind: 'password',
        username: pending.identifier,
        password: pending.password,
      });
      await clearPendingCredential(origin);
      // The account is kept, so its alias is no longer this sign-up's to turn off.
      if (pending.alias) {
        await forgetNewAlias(origin).catch((err) => {
          log('error', 'FormMask: could not forget a saved alias', err);
        });
      }
    }
    await updateBadgeForTab(tabId, shownBy(ctx.sender, origin));
    return result;
  });
}
