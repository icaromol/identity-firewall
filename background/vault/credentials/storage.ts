// Reads/writes the credentials array nested inside each origin's Tier 3
// site payload (ADR-015), via vault/storage.ts's readSitePayload/
// updateSitePayload(WithResult) -- never the index's other entries or
// other sites' payloads.

import { base64ToBytes } from '../../../shared/bytes';
import type { SavedLogin } from '../../../shared/messages';
import type { CanonicalOrigin } from '../../../shared/origin';
import {
  type CredentialRecord,
  isAccount,
  type ServiceIdentityMeta,
  type SitePayload,
  usernameOf,
} from '../../../shared/vault-schema';
import { createServiceIdentity } from '../../identity/storage';
import { deriveSitePayloadKey } from '../siteKey';
import { adoptLogins, codeKeyOf, itemKey, stamp } from '../stamps';
import { readSitePayload, readVaultIndex, updateTiers } from '../storage';
import { conflictsWithout } from '../writes';

// Resolves BOTH a ServiceIdentityMeta and its derived site-payload key
// together from a single index read -- deriving the key needs RootSecret
// (index.rootIdentity), and locating the payload needs the meta entry's
// payloadStorageKey (also in the index), so one read serves both. Returns
// null if the origin has never had a Service Identity created for it.
async function resolveSite(
  origin: CanonicalOrigin,
): Promise<{ meta: ServiceIdentityMeta; siteKey: CryptoKey } | null> {
  const index = await readVaultIndex();
  const meta = index.serviceIdentities[origin];
  if (!meta) {
    return null;
  }
  const rootSecret = base64ToBytes(index.rootIdentity.rootSecretB64);
  const siteKey = await deriveSitePayloadKey(rootSecret, origin);
  return { meta, siteKey };
}

export async function getCredentials(origin: CanonicalOrigin): Promise<CredentialRecord[]> {
  const site = await resolveSite(origin);
  if (!site) {
    return [];
  }
  const payload = await readSitePayload(site.meta.payloadStorageKey, site.siteKey);
  return payload.credentials;
}

// Every saved login across sites, without the passwords. The index's
// credentialKinds is not maintained, so each site's payload is read.
export async function listSavedLogins(): Promise<SavedLogin[]> {
  const index = await readVaultIndex();
  const rootSecret = base64ToBytes(index.rootIdentity.rootSecretB64);
  const perSite = await Promise.all(
    Object.entries(index.serviceIdentities)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(async ([origin, meta]) => {
        const siteKey = await deriveSitePayloadKey(rootSecret, origin as CanonicalOrigin);
        const { credentials } = await readSitePayload(meta.payloadStorageKey, siteKey);
        return credentials.map((credential) => ({
          origin,
          kind: credential.kind,
          username: usernameOf(credential),
        }));
      }),
  );
  return perSite.flat();
}

export async function saveCredential(
  origin: CanonicalOrigin,
  credential: CredentialRecord,
): Promise<CredentialRecord> {
  // createServiceIdentity is idempotent and, since the vault tiering
  // refactor, already creates BOTH the index entry and an empty Tier 3
  // site payload in one call (identity/storage.ts, Step 5) -- reusing it
  // here is simpler and safer than the pre-tiering design, which avoided a
  // separate create-then-save step specifically to dodge a two-write race
  // that could leave an orphaned empty record with no credential ever
  // saved. That race is no longer dangerous: index and site-payload are now
  // genuinely separate encrypted blobs, so "identity exists with an empty
  // payload" is itself a valid, retriable state, not a broken one -- if
  // another message lands between createServiceIdentity's write and this
  // function's own site-payload write below, the worst case is simply that
  // the credential isn't saved YET, exactly as if this whole call hadn't
  // run at all.
  const meta = await createServiceIdentity(origin);
  const index = await readVaultIndex();
  const rootSecret = base64ToBytes(index.rootIdentity.rootSecretB64);
  const siteKey = await deriveSitePayloadKey(rootSecret, origin);

  const blob = { payloadStorageKey: meta.payloadStorageKey, siteKey };
  await updateTiers(blob, ({ index: current, site }) => {
    const draft = site as SitePayload;
    const username = usernameOf(credential);
    const previous = draft.credentials.find((c) => isAccount(c, credential.kind, username));
    // Saving the same login again is not a change.
    if (JSON.stringify(previous) === JSON.stringify(credential)) return {};
    const others = draft.credentials.filter((c) => c !== previous);
    const codeKey = codeKeyOf(current);
    return {
      site: { ...draft, credentials: [...others, credential] },
      index: stamp(
        adoptLogins(current, [{ origin, kind: credential.kind, username }], codeKey, [
          ...(current.codeKeys ?? []),
        ]),
        itemKey.login(codeKey, origin, credential.kind, username),
        { replaced: previous !== undefined },
      ),
    };
  });
  return credential;
}

export async function deleteCredential(
  origin: CanonicalOrigin,
  kind: CredentialRecord['kind'],
  username: string | null,
): Promise<void> {
  const site = await resolveSite(origin);
  if (!site) {
    return; // origin never had a Service Identity created -- nothing to delete
  }

  const blob = { payloadStorageKey: site.meta.payloadStorageKey, siteKey: site.siteKey };
  await updateTiers(blob, ({ index, conflicts, site: draft }) => {
    const payload = draft as SitePayload;
    const filtered = payload.credentials.filter((c) => !isAccount(c, kind, username));
    if (filtered.length === payload.credentials.length) return { discardUndo: true };
    const codeKey = codeKeyOf(index);
    const key = itemKey.login(codeKey, origin, kind, username);
    const adopted = adoptLogins(index, [{ origin, kind, username }], codeKey, [
      ...(index.codeKeys ?? []),
    ]);
    return {
      site: { ...payload, credentials: filtered },
      index: stamp(adopted, key, { deleted: true }),
      conflicts: conflictsWithout(conflicts, [key], codeKey),
      discardUndo: true,
    };
  });
}
