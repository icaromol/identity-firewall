// Reads/writes the top-level PersonalData tier (ADR-015's Tier 2, its own
// storage key, if_vault_personal_data_v1) via vault/storage.ts's
// readPersonalDataBlob/updateTiers -- one write path,
// same convention as every other capability module.

import { stripUndefinedValues } from '../../../shared/patch';
import {
  type CustomField,
  CustomFieldSchema,
  MAX_CUSTOM_FIELDS,
  type PersonalData,
  PersonalDataFieldNameSchema,
  type PersonalDataPatch,
} from '../../../shared/vault-schema';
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
export async function setPersonalData(patch: PersonalDataPatch): Promise<PersonalData> {
  const cleanPatch = stripUndefinedValues(patch) as PersonalDataPatch;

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
      ...(cleared.length > 0 && {
        conflicts: conflictsWithout(conflicts, cleared),
        discardUndo: true,
      }),
    };
  });
  return saved;
}

export async function saveCustomField(
  input: Omit<CustomField, 'id'> & { id?: string },
): Promise<PersonalData> {
  const field = CustomFieldSchema.parse({ ...input, id: input.id ?? crypto.randomUUID() });

  let saved: PersonalData = {};
  await updateTiers(null, ({ index, personalData }) => {
    saved = personalData;
    const fields = personalData.customFields ?? [];
    const previous = fields.find((f) => f.id === field.id);
    if (input.id && !previous) throw new Error('CUSTOM_FIELD_NOT_FOUND');
    if (!previous && fields.length >= MAX_CUSTOM_FIELDS) {
      throw new Error(`At most ${MAX_CUSTOM_FIELDS} custom fields are allowed.`);
    }
    // Only a new label is checked: a join can bring in two fields with one label,
    // and their values must stay editable.
    const label = field.label.toLowerCase();
    if (
      previous?.label.toLowerCase() !== label &&
      fields.some((f) => f.id !== field.id && f.label.toLowerCase() === label)
    ) {
      throw new Error('A custom field with this label already exists.');
    }
    if (previous?.label === field.label && previous.value === field.value) return {};

    saved = {
      ...personalData,
      customFields: previous
        ? fields.map((f) => (f.id === field.id ? field : f))
        : [...fields, field],
    };
    return {
      personalData: saved,
      index: stamp(index, itemKey.custom(field.id), { replaced: previous !== undefined }),
    };
  });
  return saved;
}

export async function deleteCustomField(id: string): Promise<PersonalData> {
  let saved: PersonalData = {};
  await updateTiers(null, ({ index, personalData, conflicts }) => {
    saved = personalData;
    const { customFields = [], ...others } = personalData;
    if (!customFields.some((f) => f.id === id)) return { discardUndo: true };

    const rest = customFields.filter((f) => f.id !== id);
    saved = rest.length > 0 ? { ...others, customFields: rest } : others;
    const key = itemKey.custom(id);
    return {
      personalData: saved,
      index: stamp(index, key, { deleted: true }),
      conflicts: conflictsWithout(conflicts, [key]),
      discardUndo: true,
    };
  });
  return saved;
}
