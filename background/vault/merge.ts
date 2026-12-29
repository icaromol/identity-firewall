// Joining two vaults and resolving what differs (ADR-024). No storage. The join
// itself has no clock or randomness: mergeVaults(mergeVaults(a, b), b) equals
// mergeVaults(a, b).

import { providerLabel } from '../../shared/aliasProviders';
import type { MergeChange } from '../../shared/messages';
import {
  type AliasProviderConfig,
  type AliasRecord,
  type Conflict,
  type CredentialRecord,
  type CustomField,
  isAccount,
  PERSONAL_DATA_FIELD_LABELS,
  type Persona,
  type PersonalData,
  PersonalDataFieldNameSchema,
  PersonaValuesSchema,
  type PolicyRule,
  type PrivacyLedgerEntry,
  type SitePayload,
  type SiteRoot,
  type Stamp,
  type SubmissionEntry,
  usernameOf,
  type VaultIndex,
} from '../../shared/vault-schema';
import { adoptLogins, codeKeyOf, itemKey, type Login, stamp, versionId } from './stamps';

export interface VaultSnapshot {
  index: VaultIndex;
  personalData: PersonalData;
  sitePayloads: Record<string, SitePayload>;
  conflicts: Conflict[];
  fixedAppSaltB64: string;
}

type Item = Conflict['item'];

export function keyOf(item: Item, codeKey: string): string {
  switch (item.type) {
    case 'login':
      return itemKey.login(codeKey, item.origin, item.value.kind, usernameOf(item.value));
    case 'alias':
      return itemKey.alias(item.origin, item.value.field);
    case 'personal':
      return itemKey.personal(item.field);
    case 'custom':
      return itemKey.custom(item.value.id);
    case 'persona':
      return itemKey.persona(item.value.id);
    case 'rule':
      return itemKey.rule(item.origin, item.field);
    case 'identity':
      return itemKey.identity(item.origin);
    case 'aliasProvider':
      return itemKey.aliasProvider();
  }
}

// Items carry a random name in their stamp. A site's root that was never chosen
// has none and is told apart by its salt, which is random and not secret.
const versionOf = (item: Item, stamp: Stamp | undefined) =>
  stamp?.id ?? (item.type === 'identity' ? item.value.saltB64 : '');

export const conflictId = (conflict: Conflict, codeKey: string) =>
  versionId(keyOf(conflict.item, codeKey), conflict.versions[0] as string);

/** False for a side whose lists are older than the latest "delete all records". */
const sawWipe = (index: VaultIndex, deletedAt: Map<string, number>) =>
  (index.stamps?.[itemKey.records(null)]?.at ?? -1) >= (deletedAt.get(itemKey.records(null)) ?? -1);

/**
 * The sites that have been handed a synthetic value: none of them may move.
 * A "delete all records" on either side empties what came before it: the list of
 * a side that never saw that deletion is older than it.
 */
function syntheticSites(index: VaultIndex, deletedAt = new Map<string, number>()): Set<string> {
  const wiped = deletedAt.get(itemKey.records(null)) ?? -1;
  return new Set([
    ...(sawWipe(index, deletedAt) ? (index.syntheticSites ?? []) : []),
    ...index.privacyLedger
      .filter(
        (entry) => Object.values(entry.disclosedFields).includes('synthetic') && entry.at > wiped,
      )
      .map((entry) => entry.origin),
  ]);
}

export function defaultRoot({ index, fixedAppSaltB64 }: VaultSnapshot): SiteRoot {
  return { rootSecretB64: index.rootIdentity.rootSecretB64, saltB64: fixedAppSaltB64 };
}

const sameRoot = (a: SiteRoot, b: SiteRoot) =>
  a.rootSecretB64 === b.rootSecretB64 && a.saltB64 === b.saltB64;

/** Every single-valued thing of a vault, by key. */
function itemsOf(snapshot: VaultSnapshot, codeKey = codeKeyOf(snapshot.index)): Map<string, Item> {
  const { index, personalData, sitePayloads } = snapshot;
  const items: Item[] = [];
  for (const [origin, payload] of Object.entries(sitePayloads)) {
    for (const value of payload.credentials) items.push({ type: 'login', origin, value });
    for (const value of payload.aliases) items.push({ type: 'alias', origin, value });
  }
  for (const field of PersonalDataFieldNameSchema.options) {
    const value = personalData[field];
    // An emptied field is a deleted one.
    if (value) items.push({ type: 'personal', field, value });
  }
  for (const value of personalData.customFields ?? []) items.push({ type: 'custom', value });
  for (const value of personalData.personas ?? []) items.push({ type: 'persona', value });
  for (const rule of index.policies) {
    const origin = rule.scope.kind === 'origin' ? rule.scope.origin : null;
    items.push({
      type: 'rule',
      origin,
      field: rule.fieldType,
      value: rule.action,
      ...(rule.personaId && { personaId: rule.personaId }),
    });
  }
  if (index.aliasProviderConfig.provider !== 'none') {
    items.push({ type: 'aliasProvider', value: index.aliasProviderConfig });
  }
  const known = new Set([
    ...Object.keys(index.serviceIdentities),
    ...Object.keys(index.siteRoots ?? {}),
    ...syntheticSites(index),
  ]);
  for (const origin of known) {
    const value = index.siteRoots?.[origin] ?? defaultRoot(snapshot);
    items.push({ type: 'identity', origin, value });
  }
  return new Map(items.map((item) => [keyOf(item, codeKey), item]));
}

function sameValue(a: Item, b: Item): boolean {
  if (a.type === 'login' && b.type === 'login') {
    const x = a.value;
    const y = b.value;
    if (x.kind === 'password') {
      return isAccount(y, x.kind, x.username) && y.kind === 'password' && x.password === y.password;
    }
    return y.kind === 'passkey' && x.rpId === y.rpId && x.credentialId === y.credentialId;
  }
  if (a.type === 'alias' && b.type === 'alias') {
    return (
      a.value.value === b.value.value &&
      a.value.provider === b.value.provider &&
      a.value.providerAliasId === b.value.providerAliasId
    );
  }
  if (a.type === 'identity' && b.type === 'identity') return sameRoot(a.value, b.value);
  if (a.type === 'custom' && b.type === 'custom') {
    return a.value.label === b.value.label && a.value.value === b.value.value;
  }
  if (a.type === 'persona' && b.type === 'persona') {
    const x = a.value;
    const y = b.value;
    return (
      x.name === y.name &&
      x.country === y.country &&
      PersonaValuesSchema.keyof().options.every((field) => x.values[field] === y.values[field])
    );
  }
  if (a.type === 'aliasProvider' && b.type === 'aliasProvider') {
    const x = a.value;
    const y = b.value;
    return (
      x.provider === y.provider &&
      x.apiKey === y.apiKey &&
      x.domain === y.domain &&
      x.baseUrl === y.baseUrl
    );
  }
  if (a.type === 'rule' && b.type === 'rule') {
    return a.value === b.value && a.personaId === b.personaId;
  }
  return a.value === b.value;
}

/** Names every item written before versions had names. */
export function addVersions(snapshot: VaultSnapshot, newId: () => string): VaultSnapshot {
  const stamps = { ...snapshot.index.stamps };
  let added = false;
  for (const [key, item] of itemsOf(snapshot)) {
    if (item.type === 'identity' || stamps[key]?.id) continue;
    stamps[key] = { ...(stamps[key] ?? { at: 0 }), id: newId() };
    added = true;
  }
  return added ? { ...snapshot, index: { ...snapshot.index, stamps } } : snapshot;
}

/**
 * A value or difference an undo brings back gets a new name: the other device may
 * have rejected the old one, and the value would then be replaced, or the
 * difference dropped, without asking (ADR-028).
 */
export function renameRestored(
  current: VaultSnapshot,
  restored: VaultSnapshot,
  newId: () => string,
): VaultSnapshot {
  const codeKey = codeKeyOf(current.index);
  const now = itemsOf(current);
  const stamps = { ...restored.index.stamps };
  for (const [key, item] of itemsOf(restored)) {
    const present = now.get(key);
    const id = stamps[key]?.id;
    if (present && sameValue(present, item) && (!id || id === current.index.stamps?.[key]?.id)) {
      continue;
    }
    stamps[key] = { ...(stamps[key] ?? { at: 0 }), id: newId() };
  }
  const listed = new Set(
    current.conflicts.flatMap((c) => c.versions.map((v) => versionId(keyOf(c.item, codeKey), v))),
  );
  const conflicts = restored.conflicts.map((conflict) => {
    const key = keyOf(conflict.item, codeKey);
    if (conflict.versions.every((v) => listed.has(versionId(key, v)))) return conflict;
    // First, so that the difference keeps its id once the rejected names are dropped.
    return { ...conflict, versions: [newId(), ...conflict.versions] };
  });
  return { ...restored, index: { ...restored.index, stamps }, conflicts };
}

/** The latest deletion of each key, on either side. */
function deletions(a: VaultIndex, b: VaultIndex): Map<string, number> {
  const deletedAt = new Map<string, number>();
  for (const stamps of [a.stamps ?? {}, b.stamps ?? {}]) {
    for (const [key, { at, deleted }] of Object.entries(stamps)) {
      if (deleted) deletedAt.set(key, Math.max(at, deletedAt.get(key) ?? 0));
    }
  }
  return deletedAt;
}

// Union that keeps as many copies as the side with more of them.
function union<T>(local: T[], incoming: T[]): T[] {
  const left = new Map<string, number>();
  for (const entry of local) {
    const text = JSON.stringify(entry);
    left.set(text, (left.get(text) ?? 0) + 1);
  }
  const extra = incoming.filter((entry) => {
    const text = JSON.stringify(entry);
    const count = left.get(text) ?? 0;
    left.set(text, count - 1);
    return count <= 0;
  });
  return [...local, ...extra];
}

const unionSet = (local: string[] = [], incoming: string[] = []) => [
  ...new Set([...local, ...incoming]),
];

/** Writes the winning items back into the three tiers. */
function build(
  base: VaultSnapshot,
  index: VaultIndex,
  items: Map<string, Item>,
  conflicts: Conflict[],
): VaultSnapshot {
  const personalData: PersonalData = {};
  const customFields: CustomField[] = [];
  const personas: Persona[] = [];
  const policies: PolicyRule[] = [];
  let aliasProviderConfig: AliasProviderConfig = { provider: 'none' };
  const siteRoots: Record<string, SiteRoot> = {};
  const credentials = new Map<string, CredentialRecord[]>();
  const aliases = new Map<string, AliasRecord[]>();
  const add = <T>(map: Map<string, T[]>, origin: string, value: T) =>
    map.set(origin, [...(map.get(origin) ?? []), value]);

  for (const item of items.values()) {
    if (item.type === 'login') add(credentials, item.origin, item.value);
    else if (item.type === 'alias') add(aliases, item.origin, item.value);
    else if (item.type === 'personal') personalData[item.field] = item.value;
    else if (item.type === 'custom') customFields.push(item.value);
    else if (item.type === 'persona') personas.push(item.value);
    else if (item.type === 'aliasProvider') aliasProviderConfig = item.value;
    else if (item.type === 'rule') {
      const scope = item.origin
        ? ({ kind: 'origin', origin: item.origin } as const)
        : ({ kind: 'global' } as const);
      policies.push({
        scope,
        fieldType: item.field,
        action: item.value,
        ...(item.personaId && { personaId: item.personaId }),
      });
    } else if (!sameRoot(item.value, defaultRoot(base))) {
      siteRoots[item.origin] = item.value;
    }
  }

  const sitePayloads: Record<string, SitePayload> = {};
  const serviceIdentities: VaultIndex['serviceIdentities'] = {};
  for (const [origin, meta] of Object.entries(index.serviceIdentities)) {
    const siteAliases = aliases.get(origin) ?? [];
    sitePayloads[origin] = {
      origin,
      credentials: credentials.get(origin) ?? [],
      aliases: siteAliases,
    };
    serviceIdentities[origin] = { ...meta, aliasCount: siteAliases.length };
  }

  if (customFields.length > 0) personalData.customFields = customFields;
  if (personas.length > 0) personalData.personas = personas;
  // This device's default stays, while its identity does.
  const { defaultPersonaId } = base.personalData;
  if (personas.some((persona) => persona.id === defaultPersonaId)) {
    personalData.defaultPersonaId = defaultPersonaId;
  }

  return {
    ...base,
    index: { ...index, serviceIdentities, policies, aliasProviderConfig, siteRoots },
    personalData,
    sitePayloads,
    conflicts,
  };
}

// Every login a side holds, in use or listed as a difference.
const loginsOf = ({ sitePayloads, conflicts }: VaultSnapshot): Login[] =>
  [
    ...Object.entries(sitePayloads).flatMap(([origin, payload]) =>
      payload.credentials.map((value) => ({ origin, value })),
    ),
    ...conflicts.flatMap(({ item }) => (item.type === 'login' ? [item] : [])),
  ].map(({ origin, value }) => ({ origin, kind: value.kind, username: usernameOf(value) }));

export function mergeVaults(local: VaultSnapshot, incoming: VaultSnapshot): VaultSnapshot {
  const codeKey = codeKeyOf(local.index);
  const codeKeys = unionSet(local.index.codeKeys, [
    codeKeyOf(incoming.index),
    ...(incoming.index.codeKeys ?? []),
  ]).filter((other) => other !== codeKey);
  const logins = [...loginsOf(local), ...loginsOf(incoming)];
  const a = adoptLogins(local.index, logins, codeKey, codeKeys);
  const b = adoptLogins(incoming.index, logins, codeKey, codeKeys);
  const localItems = itemsOf(local);
  const incomingItems = itemsOf(incoming, codeKey);
  const dismissed = new Set([...(a.dismissed ?? []), ...(b.dismissed ?? [])]);
  const deletedAt = deletions(a, b);
  const localSynthetic = syntheticSites(a, deletedAt);
  const incomingSynthetic = syntheticSites(b, deletedAt);

  const items = new Map<string, Item>();
  const stamps: Record<string, Stamp> = {};
  const found: Conflict[] = [];

  for (const key of new Set([...localItems.keys(), ...incomingItems.keys()])) {
    const alive = (item: Item | undefined, index: VaultIndex) => {
      const written = index.stamps?.[key];
      const at = written?.at ?? 0;
      const gone = deletedAt.get(key);
      return item && (gone === undefined || at > gone)
        ? { item, at, id: written?.id, version: versionOf(item, written) }
        : undefined;
    };
    const mine = alive(localItems.get(key), a);
    const theirs = alive(incomingItems.get(key), b);
    let winner = mine ?? theirs;
    if (!winner) continue;

    if (mine && theirs) {
      let settled = false;
      if (mine.item.type === 'identity') {
        // A site that was only ever handed one side's value keeps that one.
        const sentMine = localSynthetic.has(mine.item.origin);
        const sentTheirs = incomingSynthetic.has(mine.item.origin);
        if (!sentMine && sentTheirs) winner = theirs;
        settled = !sentMine || !sentTheirs;
      }
      if (sameValue(mine.item, theirs.item)) {
        // Same alias, newer on/off state.
        winner = theirs.at > mine.at ? theirs : mine;
      } else if (!settled) {
        const mineOut = dismissed.has(versionId(key, mine.version));
        const theirsOut = dismissed.has(versionId(key, theirs.version));
        if (mineOut && !theirsOut) winner = theirs;
        else if (mineOut === theirsOut) {
          found.push({ at: theirs.at, versions: [theirs.version], item: theirs.item });
        }
      }
    }
    items.set(key, winner.item);
    if (winner.at > 0 || winner.id) {
      stamps[key] = winner.id ? { at: winner.at, id: winner.id } : { at: winner.at };
    }
  }

  for (const [key, at] of deletedAt) {
    if (!items.has(key)) stamps[key] = { at, deleted: true };
  }

  const kept = (entry: PrivacyLedgerEntry | SubmissionEntry) =>
    entry.at >
    Math.max(
      deletedAt.get(itemKey.records(null)) ?? -1,
      deletedAt.get(itemKey.records(entry.origin)) ?? -1,
    );
  const records = <T extends PrivacyLedgerEntry | SubmissionEntry>(mine: T[], theirs: T[]) =>
    union(mine.filter(kept), theirs.filter(kept)).sort((x, y) => x.at - y.at);

  const serviceIdentities = { ...a.serviceIdentities };
  for (const [origin, meta] of Object.entries(b.serviceIdentities)) {
    // A new site gets its storage key from whoever writes it.
    serviceIdentities[origin] ??= { ...meta, payloadStorageKey: '' };
  }

  // Rejecting a version drops that version only; copies of one value are one entry.
  const conflicts: Conflict[] = [];
  // A "delete all records" also drops the fake value differences listed before it.
  const listed = (side: VaultSnapshot) =>
    side.conflicts.filter((c) => c.item.type !== 'identity' || sawWipe(side.index, deletedAt));
  for (const conflict of [...listed(local), ...listed(incoming), ...found]) {
    const key = keyOf(conflict.item, codeKey);
    const current = items.get(key);
    if (!current || sameValue(current, conflict.item)) continue;
    const versions = conflict.versions.filter((v) => !dismissed.has(versionId(key, v)));
    if (versions.length === 0) continue;
    const same = conflicts.find(
      (other) => keyOf(other.item, codeKey) === key && sameValue(other.item, conflict.item),
    );
    if (same) same.versions = unionSet(same.versions, versions);
    else conflicts.push({ ...conflict, versions });
  }

  const index: VaultIndex = {
    ...a,
    serviceIdentities,
    privacyLedger: records(a.privacyLedger, b.privacyLedger),
    submissionHistory: records(a.submissionHistory, b.submissionHistory),
    highTrustOrigins: unionSet(a.highTrustOrigins, b.highTrustOrigins).filter((origin) => {
      const gone = deletedAt.get(itemKey.trust(origin));
      if (gone === undefined) return true;
      return [a, b].some(
        (side) =>
          side.highTrustOrigins.includes(origin) &&
          (side.stamps?.[itemKey.trust(origin)]?.at ?? 0) > gone,
      );
    }),
    syntheticSites: unionSet([...localSynthetic], [...incomingSynthetic]),
    stamps,
    dismissed: [...dismissed],
    codeKeys,
  };
  for (const origin of index.highTrustOrigins) {
    const key = itemKey.trust(origin);
    const at = Math.max(a.stamps?.[key]?.at ?? 0, b.stamps?.[key]?.at ?? 0);
    if (at > 0) index.stamps = { ...index.stamps, [key]: { at } };
  }

  return build(local, index, items, conflicts);
}

/** Settles the listed differences for this device's value or the other one. */
export function resolveConflicts(
  snapshot: VaultSnapshot,
  ids: string[],
  use: 'local' | 'other',
): VaultSnapshot {
  const wanted = new Set(ids);
  const codeKey = codeKeyOf(snapshot.index);
  const items = itemsOf(snapshot);
  let index = snapshot.index;
  const remaining: Conflict[] = [];
  const taken = new Set<string>();

  for (const conflict of snapshot.conflicts) {
    const key = keyOf(conflict.item, codeKey);
    const current = items.get(key);
    // Two other values for one thing: taking them all keeps the second one listed.
    if (!wanted.has(conflictId(conflict, codeKey)) || !current || taken.has(key)) {
      remaining.push(conflict);
      continue;
    }
    const version = versionOf(current, index.stamps?.[key]);
    // The versions left out: this device's own, or the other one.
    const out = (use === 'local' ? conflict.versions : [version]).map((v) => versionId(key, v));
    if (use === 'other') {
      items.set(key, conflict.item);
      taken.add(key);
    }
    // A new name: the other device may have rejected the old one, and a chosen
    // value must not count as rejected when the two meet again.
    index = stamp(index, key, { id: crypto.randomUUID() });
    index = { ...index, dismissed: unionSet(index.dismissed, out) };
  }
  return build(snapshot, index, items, remaining);
}

const site = (origin: string | null) => origin ?? 'all sites';

export function describeItem(item: Item): string {
  switch (item.type) {
    case 'login':
      return item.value.kind === 'passkey'
        ? `Passkey for ${item.origin}`
        : `Login for ${item.origin} (${item.value.username ?? 'no username'})`;
    case 'alias':
      return `E-mail alias for ${item.origin}`;
    case 'personal':
      return `Personal data: ${PERSONAL_DATA_FIELD_LABELS[item.field]}`;
    case 'custom':
      return `Custom field: ${item.value.label}`;
    case 'persona':
      return `Identity: ${item.value.name}`;
    case 'rule':
      return `Rule for ${PERSONAL_DATA_FIELD_LABELS[item.field]} on ${site(item.origin)}`;
    case 'identity':
      return `Generated values for ${item.origin}`;
    case 'aliasProvider':
      return `${providerLabel(item.value.provider)} account`;
  }
}

/** What a merge would change, without any secret or personal value. */
export function describeChanges(before: VaultSnapshot, after: VaultSnapshot): MergeChange[] {
  const changes: MergeChange[] = [];
  const old = itemsOf(before);
  const next = itemsOf(after);
  for (const [key, item] of next) {
    const previous = old.get(key);
    // A site identity on its own is plumbing: only a moved one is a change.
    if (!previous) {
      if (item.type !== 'identity') changes.push({ kind: 'add', label: describeItem(item) });
    } else if (!sameValue(previous, item) || aliasState(previous) !== aliasState(item)) {
      changes.push({ kind: 'update', label: describeItem(item) });
    }
  }
  for (const [key, item] of old) {
    if (!next.has(key) && item.type !== 'identity') {
      changes.push({ kind: 'remove', label: describeItem(item) });
    }
  }

  const codeKey = codeKeyOf(before.index);
  const known = new Set(before.conflicts.map((conflict) => conflictId(conflict, codeKey)));
  for (const conflict of after.conflicts) {
    if (!known.has(conflictId(conflict, codeKey))) {
      changes.push({ kind: 'conflict', label: describeItem(conflict.item) });
    }
  }

  for (const origin of after.index.highTrustOrigins) {
    if (!before.index.highTrustOrigins.includes(origin)) {
      changes.push({ kind: 'add', label: `Safe Mode for ${origin}` });
    }
  }
  for (const origin of before.index.highTrustOrigins) {
    if (!after.index.highTrustOrigins.includes(origin)) {
      changes.push({ kind: 'remove', label: `Safe Mode for ${origin}` });
    }
  }

  const count = (kind: 'add' | 'remove', from: unknown[], to: unknown[], label: string) => {
    const amount = union(from, to).length - from.length;
    if (amount > 0) changes.push({ kind, label: `${amount} ${label}` });
  };
  const { index: a } = before;
  const { index: b } = after;
  count('add', a.privacyLedger, b.privacyLedger, 'ledger record(s)');
  count('remove', b.privacyLedger, a.privacyLedger, 'ledger record(s)');
  count('add', a.submissionHistory, b.submissionHistory, 'sent form record(s)');
  count('remove', b.submissionHistory, a.submissionHistory, 'sent form record(s)');
  return changes;
}

const aliasState = (item: Item) =>
  item.type === 'alias' ? `${item.value.active} ${item.value.pendingDisable ?? false}` : '';
