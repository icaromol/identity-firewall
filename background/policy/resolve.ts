// Phase 4's Policy Engine resolution logic -- decides, per (origin,
// fieldType), whether the Firewall can act automatically or needs to
// interrupt the user. See docs/plans/phase-4-privacy-ledger-policy-engine.md's
// "Key design decisions" for why this returns a PolicyAction (ResponseType
// | 'ask'), not a bare ResponseType, and why resolution order is
// safe-mode -> origin rule -> global rule -> baseline.

import { normalizeOrigin } from '../../shared/origin';
import type { PersonalDataFieldName, PolicyAction, PolicyRule } from '../../shared/vault-schema';
import {
  NEVER_AUTO_REAL_FIELDS,
  PERSONAL_DATA_FIELD_DEFAULT_ACTION,
} from '../../shared/vault-schema';
import { type FieldShape, partsOf } from '../firewall/classifier';

// A field holding several profile fields (a full name, an address) is only
// answered automatically when every part would be answered the same way.
export function resolveFieldPolicy(
  origin: string,
  field: FieldShape,
  policies: PolicyRule[],
  isHighTrustOrigin: boolean,
  aliasProviderConfigured: boolean,
  apparentlyRequired = true,
): PolicyAction {
  const actions = partsOf(field).map((part) =>
    resolvePolicy(
      origin,
      part,
      policies,
      isHighTrustOrigin,
      aliasProviderConfigured,
      apparentlyRequired,
    ),
  );
  return actions.every((action) => action === actions[0]) ? (actions[0] as PolicyAction) : 'ask';
}

export function resolvePolicy(
  origin: string,
  fieldType: PersonalDataFieldName,
  policies: PolicyRule[],
  isHighTrustOrigin: boolean,
  aliasProviderConfigured: boolean,
  // Whether THIS specific field instance appeared apparently-required on
  // its form -- distinct from fieldType's own sensitivity. Only affects
  // the no-matching-rule fallback (below): an explicit stored PolicyRule
  // (global or origin) always wins regardless, since setting one is
  // itself the user's conscious choice to auto-decide even an optional
  // field. Defaults to true (the safer assumption when a caller doesn't
  // have this information) so omitting it never accidentally UNBLOCKS an
  // optional field.
  apparentlyRequired = true,
): PolicyAction {
  // Government/financial safe mode always wins -- overrides even an
  // explicit stored 'real'/'alias'/etc. rule for that origin, never the
  // other way round (design decision 6).
  if (isHighTrustOrigin) return 'ask';

  const normalized = normalizeOrigin(origin);

  const originRule = policies.find(
    (p) =>
      p.scope.kind === 'origin' &&
      normalizeOrigin(p.scope.origin) === normalized &&
      p.fieldType === fieldType,
  );
  const globalRule = policies.find((p) => p.scope.kind === 'global' && p.fieldType === fieldType);

  let action: PolicyAction;
  if (originRule) {
    action = originRule.action;
  } else if (globalRule) {
    action = globalRule.action;
  } else if (!apparentlyRequired) {
    // No explicit rule exists for this field, and it's apparently
    // optional -- data-model.md/privacy-model.md's own rule ("optional
    // fields are blocked by default") takes priority over
    // PERSONAL_DATA_FIELD_DEFAULT_ACTION's blanket per-fieldType baseline,
    // which knows nothing about this specific field instance's
    // required/optional status.
    action = 'deny';
  } else {
    const baseline = PERSONAL_DATA_FIELD_DEFAULT_ACTION[fieldType];
    // email's baseline is 'ask' specifically because no provider is
    // configured by default (data-model.md: "Alias, if a provider is
    // configured; otherwise Ask") -- once one is, the baseline itself
    // becomes 'alias', mirroring responseAvailability.ts's own gating.
    action =
      fieldType === 'email' && baseline === 'ask' && aliasProviderConfigured ? 'alias' : baseline;
  }

  // The real value of a national ID is never an automatic answer, even with a
  // stored rule that says so (ADR-032). A made-up value or nothing may be.
  if (NEVER_AUTO_REAL_FIELDS.has(fieldType) && (action === 'real' || action === 'alias')) {
    return 'ask';
  }

  return action;
}

/**
 * The identities the ID rules name for the parts of this field, without
 * repeats: for each part, the site's rule first.
 */
export function rulePersonaIds(
  origin: string,
  field: FieldShape,
  policies: PolicyRule[],
): string[] {
  const normalized = normalizeOrigin(origin);
  const ids = partsOf(field).flatMap((part) => {
    const rule =
      policies.find(
        (p) =>
          p.scope.kind === 'origin' &&
          normalizeOrigin(p.scope.origin) === normalized &&
          p.fieldType === part,
      ) ?? policies.find((p) => p.scope.kind === 'global' && p.fieldType === part);
    return rule?.action === 'persona' && rule.personaId ? [rule.personaId] : [];
  });
  return [...new Set(ids)];
}
