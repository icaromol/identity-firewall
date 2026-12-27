// The secret a site's fake values and key come from: this vault's own, unless the
// site arrived with another one in an import (ADR-024).

import { base64ToBytes } from '../../shared/bytes';
import type { VaultIndex } from '../../shared/vault-schema';

export interface SiteSecret {
  rootSecret: Uint8Array;
  /** Absent: this installation's own salt. */
  salt?: Uint8Array;
}

export function siteSecret(index: VaultIndex, origin: string): SiteSecret {
  const own = index.siteRoots?.[origin];
  return own
    ? { rootSecret: base64ToBytes(own.rootSecretB64), salt: base64ToBytes(own.saltB64) }
    : { rootSecret: base64ToBytes(index.rootIdentity.rootSecretB64) };
}
