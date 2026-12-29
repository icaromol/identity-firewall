// Popup-side Pinia store for M4. The ONLY place navigator.credentials.
// create()/get() with the `prf` extension is called -- background service
// workers cannot call WebAuthn at all (it requires a document context), a
// real, previously-shipped Attestto constraint (research/attestto-teardown.md
// §8.7). Only the resulting PRF bytes (or, for the passphrase fallback, the
// raw passphrase) cross the message boundary to background -- this store
// itself never touches crypto.subtle.
//
// Mirrors session.store.ts's conventions: Options-API defineStore, explicit
// message construction, MessageResponse<T> handling, the same
// status/error-handling shape (a { ok: false } handler failure and a
// rejected sendMessage transport failure both land in the same error state).
//
// PRF_EVAL_INPUT is a FIXED constant, reused identically at setup and every
// unlock -- the WebAuthn PRF extension is spec'd to be a deterministic
// function of (credential, eval input), the same property Attestto's own
// shipped code relies on (research/attestto-teardown.md). It is NOT the same
// thing as background/vault/keys.ts's PASSKEY_UNLOCK_INFO -- that's the
// server-side HKDF `info` applied AFTER this PRF output already exists; this
// is the client-side input to the PRF extension itself.
//
// The extension's own rp.id/rpId is deliberately left OUT of every WebAuthn
// call below, not manually constructed as `chrome-extension://${id}` --
// confirmed (Chrome team W3C mailing list; MDN's WebExtensions-WebAuthn page)
// that omitting rp.id/rpId lets the browser default to exactly that value
// automatically, avoiding any risk of a subtly-wrong manual format. The
// `rpId` field still sent in UnlockInput messages (required by the existing
// schema, unused by any handler logic today) is populated with the
// constructed string purely for informational/future-debugging value.
//
// A vault is always created (and restored) with a passphrase; a passkey is
// added afterwards as a second way in (ADR-022).
//
// Passkey unlock uses a PERSISTED credentialId + explicit allowCredentials,
// not discoverable-credential resolution with an empty allowCredentials --
// the latter is a real, standard WebAuthn pattern in general but unverified
// for extension-scoped rp.id values specifically, and Attestto's own shipped
// code (the one piece of real production evidence available) went the
// persisted-credentialId route for its own vault-unlock ceremony too.
//
// Chrome/Chromium only for the passkey path (see docs/plans/
// phase-2-local-identity-vault.md's M4 section) -- Firefox extensions have
// no equivalent of Chrome's zero-permission own-origin rp.id claim, and a
// live Firefox bug closes the WebExtension popup the instant a WebAuthn
// prompt appears. Firefox is passphrase-only until revisited.

import { defineStore } from 'pinia';
import { browser } from 'wxt/browser';
import { base64UrlToBytes, bytesToBase64 } from '../shared/bytes';
import type {
  AddPasskeyMessage,
  CreateRootIdentityMessage,
  ExportVaultBackupMessage,
  ExportVaultBackupResponse,
  MessageResponse,
  RemovePasskeyMessage,
  RestoreVaultBackupMessage,
  RestoreVaultBackupResponse,
  VaultBackupBundle,
  VaultLockMessage,
  VaultStatusMessage,
  VaultStatusResponse,
  VaultUnlockMessage,
  VerifyPassphraseMessage,
} from '../shared/messages';
import { VaultBackupBundleSchema } from '../shared/messages';
import { onVaultLock } from '../shared/vaultLock';

// Uint8Array<ArrayBuffer> annotations below (not bare Uint8Array) are a
// TS-only concession, not a runtime one -- see background/vault/crypto.ts's
// header comment for the full explanation of this TS 5.7+ BufferSource
// strictness. Both values here are genuinely ArrayBuffer-backed.
const PRF_EVAL_INPUT: Uint8Array<ArrayBuffer> = new TextEncoder().encode(
  'formmask:vault-unlock:prf-eval:v1',
);

function randomChallenge(): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(32));
}

function bufferSourceToBytes(source: BufferSource): Uint8Array {
  return ArrayBuffer.isView(source)
    ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength)
    : new Uint8Array(source);
}

// excludeCredentialIds stops one authenticator from being registered twice.
async function createPasskey(
  excludeCredentialIds: string[],
): Promise<{ credentialId: string; prfOutputB64: string }> {
  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge: randomChallenge(),
      rp: { name: 'FormMask' },
      user: { id: randomChallenge(), name: 'vault-unlock', displayName: 'Vault Unlock' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      excludeCredentials: toCredentialDescriptors(excludeCredentialIds),
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      extensions: { prf: { eval: { first: PRF_EVAL_INPUT } } },
    },
  })) as PublicKeyCredential | null;
  if (!credential) {
    throw new Error('WebAuthn credential creation was cancelled or failed');
  }

  const prfOutput = await obtainPrfOutputAfterCreate(credential);
  return {
    credentialId: credential.id,
    prfOutputB64: bytesToBase64(bufferSourceToBytes(prfOutput)),
  };
}

function toCredentialDescriptors(credentialIds: string[]): PublicKeyCredentialDescriptor[] {
  // `as BufferSource`: base64UrlToBytes stays bare Uint8Array since it's a
  // general-purpose codec -- see background/vault/crypto.ts's header comment.
  return credentialIds.map((id) => ({
    id: base64UrlToBytes(id) as BufferSource,
    type: 'public-key',
  }));
}

// A file read from disk is arbitrary, possibly hand-edited content: validated
// here so the user gets a readable message before anything is sent.
export async function parseAndValidateBundleFile(file: File): Promise<VaultBackupBundle> {
  const text = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON -- is it really a backup file?');
  }
  if ((parsed as { formatVersion?: unknown } | null)?.formatVersion === 1) {
    throw new Error(
      'That backup was made by an earlier version of FormMask and is not compatible with this one.',
    );
  }
  const result = VaultBackupBundleSchema.safeParse(parsed);
  if (!result.success) {
    throw new Error("That file doesn't look like a FormMask backup.");
  }
  return result.data;
}

function downloadBackupBundle(bundle: VaultBackupBundle): void {
  const json = JSON.stringify(bundle, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `formmask-backup-${Date.now()}.json`;
    anchor.click();
  } finally {
    URL.revokeObjectURL(url);
  }
}

// create()/registration commonly reports prf.enabled: true without ever
// returning results.first -- only a subsequent get()/assertion reliably
// returns it (the documented Attestto footgun). This must always be tried
// immediately after registration, never treated as "unsupported" from the
// create() response alone.
async function obtainPrfOutputAfterCreate(credential: PublicKeyCredential): Promise<BufferSource> {
  const fromCreate = credential.getClientExtensionResults().prf?.results?.first;
  if (fromCreate) return fromCreate;

  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge: randomChallenge(),
      allowCredentials: [{ id: credential.rawId, type: 'public-key' }],
      userVerification: 'required',
      extensions: { prf: { eval: { first: PRF_EVAL_INPUT } } },
    },
  })) as PublicKeyCredential | null;
  if (!assertion) {
    throw new Error('WebAuthn assertion was cancelled or failed');
  }
  const output = assertion.getClientExtensionResults().prf?.results?.first;
  if (!output) {
    throw new Error('PRF extension output unavailable');
  }
  return output;
}

export interface VaultStoreState {
  status: 'idle' | 'loading' | 'loaded' | 'error';
  error: string | null;
  initialized: boolean;
  locked: boolean;
  outdated: boolean;
  passkeyCredentialIds: string[];
}

export const useVaultStore = defineStore('vault', {
  state: (): VaultStoreState => ({
    status: 'idle',
    error: null,
    initialized: false,
    locked: true,
    outdated: false,
    passkeyCredentialIds: [],
  }),
  actions: {
    async fetchStatus(): Promise<void> {
      this.status = 'loading';
      this.error = null;

      const message: VaultStatusMessage = { type: 'VAULT_STATUS' };

      try {
        const response: MessageResponse<VaultStatusResponse> =
          await browser.runtime.sendMessage(message);
        if (response.ok) {
          this.initialized = response.data?.initialized === true;
          this.locked = response.data?.locked !== false;
          this.outdated = response.data?.outdated === true;
          this.passkeyCredentialIds = response.data?.passkeyCredentialIds ?? [];
          this.status = 'loaded';
        } else {
          this.error = response.error;
          this.status = 'error';
        }
      } catch (err) {
        this.error = err instanceof Error ? err.message : String(err);
        this.status = 'error';
      }
    },

    async setupWithPassphrase(passphrase: string, hint?: string): Promise<void> {
      this.status = 'loading';
      this.error = null;

      const message: CreateRootIdentityMessage = {
        type: 'CREATE_ROOT_IDENTITY',
        payload: { passphrase, ...(hint && { hint }) },
      };

      try {
        const response: MessageResponse<Record<string, never>> =
          await browser.runtime.sendMessage(message);
        if (response.ok) {
          this.initialized = true;
          this.locked = false;
          this.status = 'loaded';
        } else {
          this.error = response.error;
          this.status = 'error';
        }
      } catch (err) {
        this.error = err instanceof Error ? err.message : String(err);
        this.status = 'error';
      }
    },

    // The passphrase is checked BEFORE the WebAuthn ceremony, so a typo never
    // leaves an unused credential on the authenticator. The check never
    // unlocks, and a lock during the ceremony drops the registration. The
    // background checks both again when it receives ADD_PASSKEY.
    async addPasskey(passphrase: string): Promise<void> {
      this.status = 'loading';
      this.error = null;

      let lockedMeanwhile = false;
      const stopWatching = onVaultLock(() => {
        lockedMeanwhile = true;
      });

      try {
        const check: VerifyPassphraseMessage = {
          type: 'VERIFY_PASSPHRASE',
          payload: { passphrase },
        };
        const checked: MessageResponse<Record<string, never>> =
          await browser.runtime.sendMessage(check);
        if (!checked.ok) {
          this.error = checked.error;
          this.status = 'error';
          return;
        }

        const passkey = await createPasskey(this.passkeyCredentialIds);
        if (lockedMeanwhile) {
          throw new Error('VAULT_LOCKED');
        }
        const message: AddPasskeyMessage = {
          type: 'ADD_PASSKEY',
          payload: { passphrase, ...passkey },
        };
        const response: MessageResponse<Record<string, never>> =
          await browser.runtime.sendMessage(message);
        if (response.ok) {
          this.passkeyCredentialIds = [...this.passkeyCredentialIds, passkey.credentialId];
          this.status = 'loaded';
        } else {
          this.error = response.error;
          this.status = 'error';
        }
      } catch (err) {
        this.error = err instanceof Error ? err.message : String(err);
        this.status = 'error';
      } finally {
        stopWatching();
      }
    },

    async removePasskey(credentialId: string, passphrase: string): Promise<void> {
      this.status = 'loading';
      this.error = null;

      const message: RemovePasskeyMessage = {
        type: 'REMOVE_PASSKEY',
        payload: { passphrase, credentialId },
      };

      try {
        const response: MessageResponse<Record<string, never>> =
          await browser.runtime.sendMessage(message);
        if (response.ok) {
          this.passkeyCredentialIds = this.passkeyCredentialIds.filter((id) => id !== credentialId);
          this.status = 'loaded';
        } else {
          this.error = response.error;
          this.status = 'error';
        }
      } catch (err) {
        this.error = err instanceof Error ? err.message : String(err);
        this.status = 'error';
      }
    },

    async unlockWithPasskey(): Promise<void> {
      this.status = 'loading';
      this.error = null;

      try {
        if (this.passkeyCredentialIds.length === 0) {
          throw new Error('No passkey is configured for this vault');
        }
        const assertion = (await navigator.credentials.get({
          publicKey: {
            challenge: randomChallenge(),
            allowCredentials: toCredentialDescriptors(this.passkeyCredentialIds),
            userVerification: 'required',
            extensions: { prf: { eval: { first: PRF_EVAL_INPUT } } },
          },
        })) as PublicKeyCredential | null;
        if (!assertion) {
          throw new Error('WebAuthn assertion was cancelled or failed');
        }
        const output = assertion.getClientExtensionResults().prf?.results?.first;
        if (!output) {
          throw new Error('PRF extension output unavailable');
        }
        const prfOutputB64 = bytesToBase64(bufferSourceToBytes(output));

        const message: VaultUnlockMessage = {
          type: 'VAULT_UNLOCK',
          payload: {
            unlockMethod: 'passkey',
            prfOutputB64,
            credentialId: assertion.id,
            rpId: `chrome-extension://${browser.runtime.id}`,
          },
        };
        const response: MessageResponse<Record<string, never>> =
          await browser.runtime.sendMessage(message);
        if (response.ok) {
          this.locked = false;
          this.status = 'loaded';
        } else {
          this.error = response.error;
          this.status = 'error';
        }
      } catch (err) {
        this.error = err instanceof Error ? err.message : String(err);
        this.status = 'error';
      }
    },

    async unlockWithPassphrase(passphrase: string): Promise<void> {
      this.status = 'loading';
      this.error = null;

      const message: VaultUnlockMessage = {
        type: 'VAULT_UNLOCK',
        payload: { unlockMethod: 'passphrase', passphrase },
      };

      try {
        const response: MessageResponse<Record<string, never>> =
          await browser.runtime.sendMessage(message);
        if (response.ok) {
          this.locked = false;
          this.status = 'loaded';
        } else {
          this.error = response.error;
          this.status = 'error';
        }
      } catch (err) {
        this.error = err instanceof Error ? err.message : String(err);
        this.status = 'error';
      }
    },

    async lock(): Promise<void> {
      this.status = 'loading';
      this.error = null;

      const message: VaultLockMessage = { type: 'VAULT_LOCK' };

      try {
        const response: MessageResponse<Record<string, never>> =
          await browser.runtime.sendMessage(message);
        if (response.ok) {
          this.locked = true;
          this.status = 'loaded';
        } else {
          this.error = response.error;
          this.status = 'error';
        }
      } catch (err) {
        this.error = err instanceof Error ? err.message : String(err);
        this.status = 'error';
      }
    },

    async exportBackup(backupPassphrase: string): Promise<void> {
      this.status = 'loading';
      this.error = null;

      const message: ExportVaultBackupMessage = {
        type: 'EXPORT_VAULT_BACKUP',
        payload: { backupPassphrase },
      };

      try {
        const response: MessageResponse<ExportVaultBackupResponse> =
          await browser.runtime.sendMessage(message);
        if (response.ok) {
          downloadBackupBundle(response.data);
          this.status = 'loaded';
        } else {
          this.error = response.error;
          this.status = 'error';
        }
      } catch (err) {
        this.error = err instanceof Error ? err.message : String(err);
        this.status = 'error';
      }
    },

    async restoreWithPassphrase(
      file: File,
      backupPassphrase: string,
      newPassphrase: string,
    ): Promise<void> {
      this.status = 'loading';
      this.error = null;

      try {
        const bundle = await parseAndValidateBundleFile(file);
        const message: RestoreVaultBackupMessage = {
          type: 'RESTORE_VAULT_BACKUP',
          payload: { bundle, backupPassphrase, newPassphrase },
        };
        const response: MessageResponse<RestoreVaultBackupResponse> =
          await browser.runtime.sendMessage(message);
        if (response.ok) {
          this.initialized = true;
          this.locked = false;
          this.status = 'loaded';
        } else {
          this.error = response.error;
          this.status = 'error';
        }
      } catch (err) {
        this.error = err instanceof Error ? err.message : String(err);
        this.status = 'error';
      }
    },
  },
});
