// Identities (personas) in the personal data tier, next to the custom fields, so
// they are encrypted, backed up and merged with it. Their values are made up once
// and stay fixed until the user regenerates them.

import { generatePersonaValues } from '../../../shared/persona/generator';
import {
  MAX_PERSONAS,
  type Persona,
  type PersonaCountry,
  type PersonalData,
  PersonaSchema,
} from '../../../shared/vault-schema';
import { itemKey, stamp } from '../stamps';
import { type Tiers, type TiersWrite, updateTiers } from '../storage';
import { conflictsWithout } from '../writes';

function writePersonalData(change: (tiers: Tiers) => TiersWrite): Promise<PersonalData> {
  let saved: PersonalData = {};
  return updateTiers(null, (tiers) => {
    const write = change(tiers);
    saved = write.personalData ?? tiers.personalData;
    return write;
  }).then(() => saved);
}

const find = (personalData: PersonalData, id: string): Persona => {
  const persona = personalData.personas?.find((p) => p.id === id);
  if (!persona) throw new Error('PERSONA_NOT_FOUND');
  return persona;
};

/** Replaces one identity with what `edit` makes of it, as a new version. */
function editPersona(id: string, edit: (persona: Persona) => Persona): Promise<PersonalData> {
  return writePersonalData(({ index, personalData }) => {
    const persona = PersonaSchema.parse(edit(find(personalData, id)));
    return {
      personalData: {
        ...personalData,
        personas: personalData.personas?.map((p) => (p.id === id ? persona : p)),
      },
      index: stamp(index, itemKey.persona(id), { replaced: true }),
    };
  });
}

export async function createPersona(name: string, country: PersonaCountry): Promise<PersonalData> {
  const persona = PersonaSchema.parse({
    id: crypto.randomUUID(),
    name,
    country,
    values: generatePersonaValues(country),
    createdAt: Date.now(),
  });
  return writePersonalData(({ index, personalData }) => {
    const personas = personalData.personas ?? [];
    if (personas.length >= MAX_PERSONAS) {
      throw new Error(`At most ${MAX_PERSONAS} identities are allowed.`);
    }
    return {
      personalData: { ...personalData, personas: [...personas, persona] },
      index: stamp(index, itemKey.persona(persona.id)),
    };
  });
}

export function renamePersona(id: string, name: string): Promise<PersonalData> {
  return editPersona(id, (persona) => ({ ...persona, name }));
}

/** New made-up values for the same country. */
export function regeneratePersona(id: string): Promise<PersonalData> {
  return editPersona(id, (persona) => ({
    ...persona,
    values: generatePersonaValues(persona.country),
  }));
}

export function deletePersona(id: string): Promise<PersonalData> {
  return writePersonalData(({ index, personalData, conflicts }) => {
    const { personas = [], defaultPersonaId, ...others } = personalData;
    if (!personas.some((p) => p.id === id)) return { discardUndo: true };

    const rest = personas.filter((p) => p.id !== id);
    const key = itemKey.persona(id);
    return {
      personalData: {
        ...others,
        ...(rest.length > 0 && { personas: rest }),
        ...(defaultPersonaId && defaultPersonaId !== id && { defaultPersonaId }),
      },
      index: stamp(index, key, { deleted: true }),
      conflicts: conflictsWithout(conflicts, [key]),
      discardUndo: true,
    };
  });
}

/** The identity offered first, or null to always ask which one. */
export function setDefaultPersona(id: string | null): Promise<PersonalData> {
  return writePersonalData(({ personalData }) => {
    const { defaultPersonaId: _previous, ...others } = personalData;
    if (id === null) return { personalData: others };
    find(personalData, id);
    return { personalData: { ...others, defaultPersonaId: id } };
  });
}
