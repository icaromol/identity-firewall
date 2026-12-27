// What the popup preselects for a field the Policy Engine left at 'ask' (ADR-027).
// Pure, and only ever read by the popup path: the automatic path in autoApply.ts
// never sees it, so this setting cannot cause a fill on its own.

import type { ClassifiedField } from '../../shared/messages';
import { normalizeOrigin } from '../../shared/origin';
import type {
  DefaultBehaviour,
  PolicyAction,
  PolicyRule,
  ResponseType,
} from '../../shared/vault-schema';
import { NEVER_AUTO_REAL_FIELDS } from '../../shared/vault-schema';
import { type FieldShape, partsOf } from '../firewall/classifier';

// A required field never starts on Deny: where nothing may be preselected it
// asks with a blank picker, and where the setting would give Deny it gets the
// fake answer instead.
export function defaultAction(
  behaviour: DefaultBehaviour,
  origin: string,
  field: FieldShape & Pick<ClassifiedField, 'apparentlyRequired'>,
  policies: PolicyRule[],
  isHighTrustOrigin: boolean,
  available: ResponseType[],
): PolicyAction | null {
  const required = field.apparentlyRequired;
  const nothing = required ? 'ask' : null;
  if (isHighTrustOrigin) return nothing;

  const normalized = normalizeOrigin(origin);
  const parts = partsOf(field);
  const ruled = policies.some(
    (p) =>
      parts.includes(p.fieldType) &&
      (p.scope.kind === 'global' || normalizeOrigin(p.scope.origin) === normalized),
  );
  if (ruled) return nothing;

  if (behaviour === 'ask') return 'ask';
  const fake = field.fieldType === 'email' ? 'alias' : 'synthetic';
  const wanted = behaviour === 'aliasAndFake' ? fake : behaviour;
  // A real national ID is never preselected: the user picks it (ADR-032).
  if (wanted === 'real' && parts.some((p) => NEVER_AUTO_REAL_FIELDS.has(p))) return nothing;
  if (available.includes(wanted) && !(required && wanted === 'deny')) return wanted;
  if (!required) return 'deny';
  return available.includes(fake) ? fake : 'ask';
}
