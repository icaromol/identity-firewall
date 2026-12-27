// Reads/writes the top-level PersonalData tier (ADR-015's Tier 2, its own
// storage key, if_vault_personal_data_v1) via vault/storage.ts's
// readPersonalDataBlob/updateTiers -- one write path,
// same convention as every other capability module.

import { stripUndefinedValues } from '../../../shared/patch';
import { type PersonalData, PersonalDataFieldNameSchema } from '../../../shared/vault-schema';
import { itemKey, stamp } from '../stamps';
import { readPersonalDataBlob, updateTiers } from '../storage';
import { conflictsWithout } from '../writes';

export async function getPersonalData(): Promise<PersonalData> {
  return readPersonalDataBlob();
}

// Patch-style: every field already .optional(), so a key simply absent from
// `patch` leaves the stored value untouched (setPersonalData twice preserves
// fields not included in the second call -- the M6 acceptance criterion).
// See stripUndefinedValues's own comment for why an explicit `undefined`-
// valued key is stripped before merging rather than left to clobber a
// previously-saved value.
//
// Clearing a field to empty means sending '' -- PersonalDataSchema fields are
// .optional(), not .nullable(), so there's no schema-legal "delete this key"
// sentinel.
export async function setPersonalData(patch: PersonalData): Promise<PersonalData> {
  const cleanPatch = stripUndefinedValues(patch) as PersonalData;

  let saved: PersonalData = {};
  await updateTiers(null, ({ index, personalData, conflicts }) => {
    saved = { ...personalData, ...cleanPatch };
    let next = index;
    const cleared: string[] = [];
    for (const field of PersonalDataFieldNameSchema.options) {
      const previous = personalData[field] ?? '';
      const value = saved[field] ?? '';
      if (previous === value) continue;
      const key = itemKey.personal(field);
      if (!value) cleared.push(key);
      next = stamp(next, key, value ? { replaced: previous !== '' } : { deleted: true });
    }
    return {
      personalData: saved,
      ...(next !== index && { index: next }),
      ...(cleared.length > 0 && { conflicts: conflictsWithout(conflicts, cleared) }),
    };
  });
  return saved;
}
