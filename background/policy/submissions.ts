// The per-site history of submitted forms (ADR-021): labels, data types, who
// filled each field and when -- never a value. It lives in the vault index next to the
// Privacy Ledger, so it is encrypted and backed up with it.

import { browser } from 'wxt/browser';
import type {
  FieldsSubmittedMessage,
  GetSubmissionHistoryMessage,
  GetSubmissionHistoryResponse,
} from '../../shared/messages';
import { normalizeOrigin } from '../../shared/origin';
import type { SubmissionEntry } from '../../shared/vault-schema';
import { getAppSettings } from '../settings/storage';
import { createSerialQueue } from '../vault/serialQueue';
import { itemKey, stamp } from '../vault/stamps';
import { readVaultIndex, updateTiers, updateVaultIndex, VaultLockedError } from '../vault/storage';

const PENDING_KEY = 'if_pending_submissions_v1';
const MAX_PENDING = 100;
// Which submits reached the vault, so that a locked one is not taken for gone.
const WRITTEN_KEY = 'if_written_submissions_v1';
const MAX_WRITTEN = 500;
// A page can submit in a loop; the vault must not grow without bound.
const MAX_ENTRIES_PER_ORIGIN = 500;

const enqueue = createSerialQueue();

async function readPending(): Promise<SubmissionEntry[]> {
  const stored = await browser.storage.session.get(PENDING_KEY);
  return (stored[PENDING_KEY] as SubmissionEntry[] | undefined) ?? [];
}

const idOf = (entry: { origin: string; at: number }) => `${entry.at} ${entry.origin}`;

async function readWritten(): Promise<string[]> {
  const stored = await browser.storage.session.get(WRITTEN_KEY);
  return (stored[WRITTEN_KEY] as string[] | undefined) ?? [];
}

// Over the limit, the newest entry of each data type and route stays: the
// filter below and the exposure summary read their evidence from this history.
function withinLimit(entries: SubmissionEntry[]): Set<SubmissionEntry> {
  const newest = new Map<string, SubmissionEntry>();
  for (const entry of entries) {
    for (const { dataType, filledByExtension } of entry.fields) {
      if (dataType === null && !filledByExtension) continue;
      newest.set(`${dataType ?? 'unknown'}:${filledByExtension}`, entry);
    }
  }
  const kept = new Set(newest.values());
  for (const entry of entries.toReversed()) {
    if (kept.size >= MAX_ENTRIES_PER_ORIGIN) break;
    kept.add(entry);
  }
  return kept;
}

// A site the extension has filled keeps every field sent to it. Any other site
// keeps only the fields recognized as personal data.
async function append(entries: SubmissionEntry[]): Promise<number> {
  const { privacyLedger, submissionHistory } = await readVaultIndex();
  const filledSites = new Set([
    ...privacyLedger
      .filter((e) => Object.keys(e.disclosedFields).length > 0 || e.customFields?.length)
      .map((e) => e.origin),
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
      const keep = withinLimit(history.filter((e) => e.origin === origin));
      history = history.filter((e) => e.origin !== origin || keep.has(e));
    }
    return { ...draft, submissionHistory: history };
  });
  await browser.storage.session.set({
    [WRITTEN_KEY]: [...(await readWritten()), ...kept.map(idOf)].slice(-MAX_WRITTEN),
  });
  return kept.length;
}

export function handleFieldsSubmitted(
  message: FieldsSubmittedMessage,
): Promise<{ recorded: boolean }> {
  return enqueue(async () => {
    const { consentAccepted, recordSubmissions } = await getAppSettings();
    if (!consentAccepted || !recordSubmissions) return { recorded: false };
    const entry: SubmissionEntry = {
      origin: normalizeOrigin(message.payload.origin),
      at: message.payload.at ?? Date.now(),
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

// Takes back what one submission recorded: the user discarded it. False when the
// vault holds it and is locked, so nothing could be taken back yet.
export function removeSubmission(origin: string, at: number): Promise<boolean> {
  const keep = (entry: SubmissionEntry) => entry.at !== at || entry.origin !== origin;
  return enqueue(async () => {
    await browser.storage.session.set({ [PENDING_KEY]: (await readPending()).filter(keep) });
    try {
      if ((await readVaultIndex()).submissionHistory.every(keep)) return true;
      await updateTiers(null, ({ index }) => ({
        index: { ...index, submissionHistory: index.submissionHistory.filter(keep) },
        discardUndo: true,
      }));
      return true;
    } catch (err) {
      if (!(err instanceof VaultLockedError)) throw err;
      // A full list may have dropped this id, so it cannot say the vault lacks it.
      const written = await readWritten();
      return written.length < MAX_WRITTEN && !written.includes(idOf({ origin, at }));
    }
  });
}

// The ledger and the history of one origin, or of all of them when null. All of
// them also takes the identities (personas). Same queue as the writes above, so it
// never interleaves with an append or a flush.
export function deleteRecords(origin: string | null): Promise<void> {
  const keep = (entry: { origin: string }) =>
    origin !== null && normalizeOrigin(entry.origin) !== origin;
  return enqueue(async () => {
    await updateTiers(null, ({ index, personalData, conflicts }) => {
      let next = stamp(
        {
          ...index,
          privacyLedger: index.privacyLedger.filter(keep),
          submissionHistory: index.submissionHistory.filter(keep),
          ...(origin === null && { syntheticSites: [] }),
        },
        itemKey.records(origin),
        { deleted: true },
      );
      if (origin !== null) return { index: next, discardUndo: true };

      const { personas = [], defaultPersonaId: _default, ...others } = personalData;
      for (const persona of personas) {
        next = stamp(next, itemKey.persona(persona.id), { deleted: true });
      }
      return {
        index: next,
        personalData: others,
        // A waiting fake value difference names a site of the list being emptied.
        conflicts: conflicts.filter(
          (conflict) => conflict.item.type !== 'identity' && conflict.item.type !== 'persona',
        ),
        discardUndo: true,
      };
    });
    // Entries still waiting for an unlock would bring the records back.
    await browser.storage.session.set({ [PENDING_KEY]: (await readPending()).filter(keep) });
  });
}

export async function handleGetSubmissionHistory(
  message: GetSubmissionHistoryMessage,
): Promise<GetSubmissionHistoryResponse> {
  const origin = normalizeOrigin(message.payload.origin);
  const { submissionHistory } = await readVaultIndex();
  return submissionHistory.filter((entry) => entry.origin === origin);
}
