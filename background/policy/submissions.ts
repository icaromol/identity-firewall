// The per-site history of submitted forms (ADR-021): labels, data types, who
// filled each field and when -- never a value. It lives in the vault index next to the
// Privacy Ledger, so it is encrypted and backed up with it.

import { browser } from 'wxt/browser';
import type {
  FieldsSubmittedMessage,
  GetAllSubmissionHistoryResponse,
  GetSubmissionHistoryMessage,
  GetSubmissionHistoryResponse,
} from '../../shared/messages';
import { normalizeOrigin } from '../../shared/origin';
import type { SubmissionEntry } from '../../shared/vault-schema';
import { getAppSettings } from '../settings/storage';
import { createSerialQueue } from '../vault/serialQueue';
import { readVaultIndex, updateVaultIndex, VaultLockedError } from '../vault/storage';

const PENDING_KEY = 'if_pending_submissions_v1';
const MAX_PENDING = 100;
// A page can submit in a loop; the vault must not grow without bound.
const MAX_ENTRIES_PER_ORIGIN = 500;

const enqueue = createSerialQueue();

async function readPending(): Promise<SubmissionEntry[]> {
  const stored = await browser.storage.session.get(PENDING_KEY);
  return (stored[PENDING_KEY] as SubmissionEntry[] | undefined) ?? [];
}

// A site the extension has filled keeps every field sent to it. Any other site
// keeps only the fields recognized as personal data.
async function append(entries: SubmissionEntry[]): Promise<number> {
  const { privacyLedger, submissionHistory } = await readVaultIndex();
  const filledSites = new Set([
    ...privacyLedger.filter((e) => Object.keys(e.disclosedFields).length > 0).map((e) => e.origin),
    ...[...submissionHistory, ...entries]
      .filter((e) => e.fields.some((f) => f.filledByExtension))
      .map((e) => e.origin),
  ]);
  const kept = entries.flatMap((entry) => {
    if (filledSites.has(entry.origin)) return [entry];
    const fields = entry.fields.filter((f) => f.dataType);
    return fields.length > 0 ? [{ ...entry, fields }] : [];
  });
  if (kept.length === 0) return 0;

  await updateVaultIndex((draft) => {
    let history = [...draft.submissionHistory, ...kept];
    for (const origin of new Set(kept.map((e) => e.origin))) {
      const ofOrigin = history.filter((e) => e.origin === origin);
      const dropped = new Set(ofOrigin.slice(0, -MAX_ENTRIES_PER_ORIGIN));
      history = history.filter((e) => !dropped.has(e));
    }
    return { ...draft, submissionHistory: history };
  });
  return kept.length;
}

export function handleFieldsSubmitted(
  message: FieldsSubmittedMessage,
): Promise<{ recorded: boolean }> {
  return enqueue(async () => {
    if (!(await getAppSettings()).recordSubmissions) return { recorded: false };
    const entry: SubmissionEntry = {
      origin: normalizeOrigin(message.payload.origin),
      at: Date.now(),
      fields: message.payload.fields,
    };
    try {
      return { recorded: (await append([entry])) > 0 };
    } catch (err) {
      if (!(err instanceof VaultLockedError)) throw err;
      // Held in memory until the next unlock: the vault often auto-locks
      // between filling a form and sending it.
      const pending = [...(await readPending()), entry].slice(-MAX_PENDING);
      await browser.storage.session.set({ [PENDING_KEY]: pending });
      return { recorded: false };
    }
  });
}

export function flushPendingSubmissions(): Promise<void> {
  return enqueue(async () => {
    const pending = await readPending();
    if (pending.length === 0) return;
    if ((await getAppSettings()).recordSubmissions) await append(pending);
    await browser.storage.session.remove(PENDING_KEY);
  });
}

export async function handleGetSubmissionHistory(
  message: GetSubmissionHistoryMessage,
): Promise<GetSubmissionHistoryResponse> {
  const origin = normalizeOrigin(message.payload.origin);
  const { submissionHistory } = await readVaultIndex();
  return submissionHistory.filter((entry) => entry.origin === origin);
}

export async function handleGetAllSubmissionHistory(): Promise<GetAllSubmissionHistoryResponse> {
  return (await readVaultIndex()).submissionHistory;
}
