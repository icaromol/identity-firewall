// Which identity a field answered with ID is filled from (ADR-035): the one an ID
// rule names, else the one this site was last given, else the default one. With
// none of them, the user picks.

import { normalizeOrigin } from '../../shared/origin';
import type {
  PersonalData,
  PersonaRef,
  PolicyRule,
  PrivacyLedgerEntry,
} from '../../shared/vault-schema';
import { rulePersonaIds } from '../policy/resolve';
import type { FieldShape } from './classifier';

const exists = (personalData: PersonalData, id: string | undefined): id is string =>
  id !== undefined && (personalData.personas ?? []).some((p) => p.id === id);

export const personaRefs = (personalData: PersonalData): PersonaRef[] =>
  (personalData.personas ?? []).map(({ id, name }) => ({ id, name }));

/** The site keeps the identity it was given while that identity exists. */
export function sitePersonaId(
  origin: string,
  ledger: PrivacyLedgerEntry[],
  personalData: PersonalData,
): string | null {
  const site = normalizeOrigin(origin);
  for (const entry of [...ledger].reverse()) {
    if (normalizeOrigin(entry.origin) !== site) continue;
    const given = Object.values(entry.personas ?? {}).find((p) => exists(personalData, p.id));
    if (given) return given.id;
  }
  const { defaultPersonaId } = personalData;
  return exists(personalData, defaultPersonaId) ? defaultPersonaId : null;
}

export function personaIdFor(
  origin: string,
  field: FieldShape,
  policies: PolicyRule[],
  site: string | null,
  personalData: PersonalData,
): string | null {
  const ruled = rulePersonaIds(origin, field, policies).filter((id) => exists(personalData, id));
  // Rules naming two identities for one field: neither, the user picks.
  if (ruled.length > 1) return null;
  return ruled[0] ?? site;
}
