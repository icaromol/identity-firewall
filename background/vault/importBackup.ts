// Importing a backup into the vault that already exists, and the screen that
// settles what differed (ADR-024).

import { providerLabel } from '../../shared/aliasProviders';
import { base64ToBytes } from '../../shared/bytes';
import type {
  Divergence,
  DivergenceSecrets,
  MergeChange,
  VaultBackupBundle,
} from '../../shared/messages';
import { type CanonicalOrigin, normalizeOrigin } from '../../shared/origin';
import {
  type Conflict,
  isAccount,
  type Persona,
  type SiteRoot,
  usernameOf,
} from '../../shared/vault-schema';
import { generateSyntheticValue } from '../firewall/syntheticGenerator';
import { deriveServiceIdentityKeypair } from '../identity/derive';
import { openBackup } from './export';
import {
  addVersions,
  conflictId,
  defaultRoot,
  describeChanges,
  describeItem,
  mergeVaults,
  resolveConflicts,
  type VaultSnapshot,
} from './merge';
import { readSnapshot, transformVaultWithUndo } from './snapshot';
import { codeKeyOf } from './stamps';

export async function previewBackupImport(
  bundle: VaultBackupBundle,
  backupPassphrase: string,
): Promise<MergeChange[]> {
  const incoming = await openBackup(bundle, backupPassphrase);
  const local = addVersions(await readSnapshot(), () => crypto.randomUUID());
  return describeChanges(local, mergeVaults(local, incoming));
}

// Each site's public key follows the root that site uses.
async function withIdentifiers(snapshot: VaultSnapshot): Promise<VaultSnapshot> {
  const entries = await Promise.all(
    Object.entries(snapshot.index.serviceIdentities).map(async ([origin, meta]) => {
      const root = snapshot.index.siteRoots?.[origin] ?? defaultRoot(snapshot);
      const { identifierB64 } = await deriveServiceIdentityKeypair(
        base64ToBytes(root.rootSecretB64),
        origin as CanonicalOrigin,
        base64ToBytes(root.saltB64),
      );
      return [origin, { ...meta, identifierB64 }] as const;
    }),
  );
  return {
    ...snapshot,
    index: { ...snapshot.index, serviceIdentities: Object.fromEntries(entries) },
  };
}

export async function importBackup(
  bundle: VaultBackupBundle,
  backupPassphrase: string,
): Promise<void> {
  // Decrypted and validated in full before anything is read for writing.
  const incoming = await openBackup(bundle, backupPassphrase);
  await transformVaultWithUndo(
    (local) =>
      withIdentifiers(
        mergeVaults(
          addVersions(local, () => crypto.randomUUID()),
          incoming,
        ),
      ),
    (changes) => importLabel('a backup file', changes),
  );
}

const VERBS = { add: 'add', update: 'change', remove: 'remove', conflict: 'to resolve:' };

/** The name of an import, for "Undo last merge". */
export const importLabel = (what: string, changes: MergeChange[]) =>
  `Import of ${what}: ${listed(changes.map(({ kind, label }) => `${VERBS[kind]} ${label}`))}`;

/** The first few of a list, to name an action without filling the screen. */
function listed(labels: string[]): string {
  const shown = labels.slice(0, 3).join('; ');
  return labels.length > 3 ? `${shown}; and ${labels.length - 3} more` : shown;
}

// Two of the fake values a root gives a site, to tell two roots apart.
async function fakeSample(origin: string, root: SiteRoot): Promise<string> {
  const [email, phone] = await Promise.all(
    (['email', 'phone'] as const).map((field) =>
      generateSyntheticValue(
        field,
        normalizeOrigin(origin),
        base64ToBytes(root.rootSecretB64),
        base64ToBytes(root.saltB64),
      ),
    ),
  );
  return `${email}, ${phone}`;
}

// Never a password, never an API key.
async function summarize(item: Conflict['item'], personas: Persona[] | undefined): Promise<string> {
  switch (item.type) {
    case 'login':
      return item.value.kind === 'passkey'
        ? 'passkey'
        : `user: ${item.value.username ?? '(no username)'}`;
    case 'alias':
      return `${providerLabel(item.value.provider)}: ${item.value.value}${item.value.active ? '' : ' (disabled)'}`;
    case 'identity':
      return fakeSample(item.origin, item.value);
    case 'aliasProvider':
      return `${providerLabel(item.value.provider)}: ${item.value.domain ?? 'connected account'}`;
    case 'custom':
      return `${item.value.label}: ${item.value.value}`;
    case 'persona': {
      const { name, values } = item.value;
      // All of them: they are made up, and any one may be what differs.
      return `${name}: ${Object.values(values).join(', ')}`;
    }
    case 'rule': {
      if (item.value !== 'persona') return item.value;
      const { personaId } = item;
      if (!personaId) return "ID: the site's or the default identity";
      // Names repeat, so the start of the id goes with it.
      const name = personas?.find((p) => p.id === personaId)?.name;
      return name ? `ID: ${name} (${personaId.slice(0, 8)})` : `ID: ${personaId}`;
    }
    default:
      return item.value;
  }
}

function currentItem(snapshot: VaultSnapshot, other: Conflict['item']): Conflict['item'] | null {
  const { index, personalData, sitePayloads } = snapshot;
  switch (other.type) {
    case 'login': {
      const value = sitePayloads[other.origin]?.credentials.find((c) =>
        isAccount(c, other.value.kind, usernameOf(other.value)),
      );
      return value ? { ...other, value } : null;
    }
    case 'alias': {
      const value = sitePayloads[other.origin]?.aliases.find((a) => a.field === other.value.field);
      return value ? { ...other, value } : null;
    }
    case 'personal': {
      const value = personalData[other.field];
      return value ? { ...other, value } : null;
    }
    case 'custom': {
      const value = personalData.customFields?.find((f) => f.id === other.value.id);
      return value ? { ...other, value } : null;
    }
    case 'persona': {
      const value = personalData.personas?.find((p) => p.id === other.value.id);
      return value ? { ...other, value } : null;
    }
    case 'rule': {
      const rule = index.policies.find(
        (p) =>
          p.fieldType === other.field &&
          (p.scope.kind === 'origin' ? p.scope.origin : null) === other.origin,
      );
      return rule ? { ...other, value: rule.action, personaId: rule.personaId } : null;
    }
    case 'identity':
      return { ...other, value: index.siteRoots?.[other.origin] ?? defaultRoot(snapshot) };
    case 'aliasProvider':
      return index.aliasProviderConfig.provider === 'none'
        ? null
        : { ...other, value: index.aliasProviderConfig };
  }
}

export async function listDivergences(): Promise<Divergence[]> {
  const snapshot = await readSnapshot();
  const codeKey = codeKeyOf(snapshot.index);
  const list = await Promise.all(
    snapshot.conflicts.map(async (conflict) => {
      const current = currentItem(snapshot, conflict.item);
      if (!current) return [];
      return [
        {
          id: conflictId(conflict, codeKey),
          label: describeItem(conflict.item),
          local: await summarize(current, snapshot.personalData.personas),
          other: await summarize(conflict.item, snapshot.personalData.personas),
          hasPassword: conflict.item.type === 'login' && conflict.item.value.kind === 'password',
        },
      ];
    }),
  );
  return list.flat().sort((a, b) => a.label.localeCompare(b.label));
}

/** Both passwords of one difference, asked for by the user's click. */
export async function revealDivergence(id: string): Promise<DivergenceSecrets> {
  const snapshot = await readSnapshot();
  const codeKey = codeKeyOf(snapshot.index);
  const conflict = snapshot.conflicts.find((c) => conflictId(c, codeKey) === id);
  const current = conflict && currentItem(snapshot, conflict.item);
  if (
    conflict?.item.type !== 'login' ||
    conflict.item.value.kind !== 'password' ||
    current?.type !== 'login' ||
    current.value.kind !== 'password'
  ) {
    throw new Error('That difference is no longer there.');
  }
  return { local: current.value.password, other: conflict.item.value.password };
}

export async function resolveDivergences(ids: string[], use: 'local' | 'other'): Promise<void> {
  await transformVaultWithUndo(
    (snapshot) => withIdentifiers(resolveConflicts(snapshot, ids, use)),
    (_changes, before) => {
      const codeKey = codeKeyOf(before.index);
      const settled = before.conflicts.filter((c) => ids.includes(conflictId(c, codeKey)));
      const choice = use === 'local' ? "Kept this device's value" : 'Took the other value';
      return `${choice}: ${listed(settled.map((c) => describeItem(c.item)))}`;
    },
    // The other service's key must not come back by undo.
    (before, after) =>
      before.index.aliasProviderConfig.provider !== after.index.aliasProviderConfig.provider,
  );
}
