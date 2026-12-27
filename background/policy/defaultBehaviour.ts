// What the popup preselects for a field the Policy Engine left at 'ask' (ADR-027).
// Pure, and only ever read by the popup path: the automatic path in autoApply.ts
// never sees it, so this setting cannot cause a fill on its own.

import { normalizeOrigin } from '../../shared/origin';
import type {
  DefaultBehaviour,
  PolicyAction,
  PolicyRule,
  ResponseType,
} from '../../shared/vault-schema';
import { PERSONAL_DATA_FIELD_SENSITIVITY } from '../../shared/vault-schema';
import { type FieldShape, partsOf } from '../firewall/classifier';

export function defaultAction(
  behaviour: DefaultBehaviour,
  origin: string,
  field: FieldShape,
  policies: PolicyRule[],
  isHighTrustOrigin: boolean,
  available: ResponseType[],
): PolicyAction | null {
  if (isHighTrustOrigin) return null;

  const normalized = normalizeOrigin(origin);
  const parts = partsOf(field);
  const ruled = policies.some(
    (p) =>
      parts.includes(p.fieldType) &&
      (p.scope.kind === 'global' || normalizeOrigin(p.scope.origin) === normalized),
  );
  const highlySensitive = parts.some(
    (p) => PERSONAL_DATA_FIELD_SENSITIVITY[p] === 'highlySensitive',
  );
  if (ruled || highlySensitive) return null;

  if (behaviour === 'ask') return 'ask';
  if (behaviour !== 'aliasAndFake') return available.includes(behaviour) ? behaviour : 'deny';
  const fake = field.fieldType === 'email' ? 'alias' : 'synthetic';
  return available.includes(fake) ? fake : 'deny';
}
