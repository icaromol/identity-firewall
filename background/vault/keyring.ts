// The vault's one data key, wrapped separately by each unlock method
// (ADR-022). The data key is random and never changes; adding or removing a
// method only rewrites the keyring, never the encrypted vault tiers.

import { base64ToBytes, bytesToBase64 } from '../../shared/bytes';
import type { UnlockInput } from '../../shared/messages';
import { decryptBlob, encryptBlob, generateAesGcmKeyFromBits } from './crypto';
import { DEFAULT_ARGON2_PARAMS, deriveVaultUnlockKey } from './keys';
import { getOrCreateFixedAppSalt } from './salt';
import {
  getCachedUnlockKey,
  getKeyring,
  type Keyring,
  updateKeyring,
  VaultLockedError,
  type WrappedKey,
} from './storage';

export class PasskeyNotRegisteredError extends Error {
  constructor() {
    super('PASSKEY_NOT_REGISTERED');
  }
}

async function wrapDataKey(dataKey: Uint8Array, wrappingBits: Uint8Array): Promise<WrappedKey> {
  const wrappingKey = await generateAesGcmKeyFromBits(wrappingBits);
  const { iv, ciphertext } = await encryptBlob(wrappingKey, dataKey);
  return { ivB64: bytesToBase64(iv), ciphertextB64: bytesToBase64(ciphertext) };
}

export async function createKeyring(
  dataKey: Uint8Array,
  passphrase: string,
  fixedAppSalt: Uint8Array,
): Promise<Keyring> {
  const bits = await deriveVaultUnlockKey(
    { unlockMethod: 'passphrase', passphrase },
    fixedAppSalt,
    DEFAULT_ARGON2_PARAMS,
  );
  return {
    passphrase: { kdfParams: DEFAULT_ARGON2_PARAMS, ...(await wrapDataKey(dataKey, bits)) },
    passkeys: [],
  };
}

// Rejects with AES-GCM's OperationError on a wrong passphrase or PRF output.
export async function unwrapDataKey(input: UnlockInput): Promise<Uint8Array> {
  const [keyring, fixedAppSalt] = await Promise.all([getKeyring(), getOrCreateFixedAppSalt()]);
  const slot =
    input.unlockMethod === 'passphrase'
      ? keyring.passphrase
      : keyring.passkeys.find((passkey) => passkey.credentialId === input.credentialId);
  if (!slot) {
    throw new PasskeyNotRegisteredError();
  }
  const bits = await deriveVaultUnlockKey(input, fixedAppSalt, keyring.passphrase.kdfParams);
  const wrappingKey = await generateAesGcmKeyFromBits(bits);
  return decryptBlob(wrappingKey, base64ToBytes(slot.ivB64), base64ToBytes(slot.ciphertextB64));
}

// Changing the unlock methods takes an unlocked vault AND the passphrase again.
async function reauthenticate(passphrase: string): Promise<Uint8Array> {
  if (!(await getCachedUnlockKey())) {
    throw new VaultLockedError();
  }
  return unwrapDataKey({ unlockMethod: 'passphrase', passphrase });
}

// Checks the passphrase without unlocking: rejects on a locked vault.
export async function verifyPassphrase(passphrase: string): Promise<void> {
  await reauthenticate(passphrase);
}

export async function addPasskey(
  passphrase: string,
  passkey: { credentialId: string; prfOutputB64: string },
): Promise<void> {
  const dataKey = await reauthenticate(passphrase);
  const bits = await deriveVaultUnlockKey(
    { unlockMethod: 'passkey', rpId: '', ...passkey },
    await getOrCreateFixedAppSalt(),
  );
  const wrapped = await wrapDataKey(dataKey, bits);
  await updateKeyring((keyring) => ({
    ...keyring,
    passkeys: [
      ...keyring.passkeys.filter((p) => p.credentialId !== passkey.credentialId),
      { credentialId: passkey.credentialId, ...wrapped },
    ],
  }));
}

// Only passkeys can be removed: the passphrase slot has no removal path, so a
// vault can never be left without an unlock method.
export async function removePasskey(passphrase: string, credentialId: string): Promise<void> {
  await reauthenticate(passphrase);
  await updateKeyring((keyring) => {
    if (!keyring.passkeys.some((p) => p.credentialId === credentialId)) {
      throw new PasskeyNotRegisteredError();
    }
    return {
      ...keyring,
      passkeys: keyring.passkeys.filter((p) => p.credentialId !== credentialId),
    };
  });
}
