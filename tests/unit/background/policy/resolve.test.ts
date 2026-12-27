import { describe, expect, it } from 'vitest';
import { resolvePolicy } from '../../../../background/policy/resolve';
import type { PolicyRule } from '../../../../shared/vault-schema';

describe('resolvePolicy', () => {
  it('falls back to the baseline default when no rule exists', () => {
    expect(resolvePolicy('https://example.com', 'phone', [], false, false)).toBe('ask');
    expect(resolvePolicy('https://example.com', 'firstName', [], false, false)).toBe('ask');
  });

  it("returns 'alias' for email once a provider is configured, even with no rule", () => {
    expect(resolvePolicy('https://example.com', 'email', [], false, true)).toBe('alias');
    expect(resolvePolicy('https://example.com', 'email', [], false, false)).toBe('ask');
  });

  it('a global rule overrides the baseline', () => {
    const policies: PolicyRule[] = [
      { scope: { kind: 'global' }, fieldType: 'phone', action: 'real' },
    ];
    expect(resolvePolicy('https://example.com', 'phone', policies, false, false)).toBe('real');
  });

  it('an origin-scoped rule overrides both the global rule and the baseline', () => {
    const policies: PolicyRule[] = [
      { scope: { kind: 'global' }, fieldType: 'phone', action: 'real' },
      {
        scope: { kind: 'origin', origin: 'https://shop.example' },
        fieldType: 'phone',
        action: 'deny',
      },
    ];
    expect(resolvePolicy('https://shop.example', 'phone', policies, false, false)).toBe('deny');
    // A different origin isn't affected by shop.example's own rule.
    expect(resolvePolicy('https://other.example', 'phone', policies, false, false)).toBe('real');
  });

  it('matches an origin rule regardless of non-canonical port/case differences', () => {
    const policies: PolicyRule[] = [
      {
        scope: { kind: 'origin', origin: 'https://Shop.example:443' },
        fieldType: 'street',
        action: 'real',
      },
    ];
    expect(resolvePolicy('https://shop.example', 'street', policies, false, false)).toBe('real');
  });

  it('high-trust safe mode always returns "ask", beating any stored rule', () => {
    const policies: PolicyRule[] = [
      {
        scope: { kind: 'origin', origin: 'https://gov.example' },
        fieldType: 'nationalId',
        action: 'real',
      },
    ];
    expect(resolvePolicy('https://gov.example', 'nationalId', policies, true, false)).toBe('ask');
  });

  it('never resolves a national ID to its real value, even when a stored rule says so', () => {
    const policies: PolicyRule[] = [
      { scope: { kind: 'global' }, fieldType: 'nationalId', action: 'real' },
    ];
    expect(resolvePolicy('https://example.com', 'nationalId', policies, false, false)).toBe('ask');
  });

  it('honors a stored "synthetic" rule for a national ID', () => {
    const policies: PolicyRule[] = [
      { scope: { kind: 'global' }, fieldType: 'nationalId', action: 'synthetic' },
    ];
    expect(resolvePolicy('https://example.com', 'nationalId', policies, false, false)).toBe(
      'synthetic',
    );
  });

  it('still honors a stored "deny" rule for a national ID', () => {
    const policies: PolicyRule[] = [
      { scope: { kind: 'global' }, fieldType: 'nationalId', action: 'deny' },
    ];
    expect(resolvePolicy('https://example.com', 'nationalId', policies, false, false)).toBe('deny');
  });

  it('an apparently-optional field with no matching rule defaults to "deny", not the fieldType baseline', () => {
    // name's baseline (PERSONAL_DATA_FIELD_DEFAULT_ACTION) is 'ask' -- but
    // "optional fields are blocked by default" (data-model.md) takes
    // priority when nothing more specific has been set for this field.
    expect(resolvePolicy('https://example.com', 'firstName', [], false, false, false)).toBe('deny');
  });

  it('defaults apparentlyRequired to true when the caller omits it, preserving the fieldType baseline', () => {
    expect(resolvePolicy('https://example.com', 'firstName', [], false, false)).toBe('ask');
  });

  it('an explicit stored rule still applies to an apparently-optional field, overriding the optional-blocks default', () => {
    const policies: PolicyRule[] = [
      { scope: { kind: 'global' }, fieldType: 'firstName', action: 'real' },
    ];
    expect(resolvePolicy('https://example.com', 'firstName', policies, false, false, false)).toBe(
      'real',
    );
  });
});
