import { describe, expect, it } from 'vitest';
import { computeAutoApply } from '../../../../background/policy/autoApply';
import type { ClassifiedForm } from '../../../../shared/messages';
import type { PersonalData, PolicyRule } from '../../../../shared/vault-schema';

function form(fields: ClassifiedForm['fields']): ClassifiedForm {
  return { formIndex: 0, action: null, method: null, fields };
}

function field(
  fieldType: ClassifiedForm['fields'][number]['fieldType'],
  overrides: Partial<ClassifiedForm['fields'][number]> = {},
): ClassifiedForm['fields'][number] {
  return {
    tagName: 'input',
    type: 'text',
    name: fieldType,
    id: null,
    required: true,
    autocomplete: null,
    fieldType,
    sensitivity: fieldType ? 'private' : null,
    apparentlyRequired: true,
    ...overrides,
  };
}

const baseContext = {
  policies: [] as PolicyRule[],
  personalData: {} as PersonalData,
  isHighTrustOrigin: false,
  aliasProviderConfigured: false,
  siteAlias: null,
  autoFillReal: false,
  // Phase 5 M6 -- only actually consumed by a 'synthetic' resolution's
  // ADR-016 derivation; every other branch below ignores it.
  rootSecret: new Uint8Array(32).fill(7),
};

describe('computeAutoApply', () => {
  it('is not fullyResolved when the only recognized field falls back to the "ask" baseline', async () => {
    const result = await computeAutoApply(
      'https://example.com',
      form([field('firstName')]),
      baseContext,
    );
    expect(result.fullyResolved).toBe(false);
    expect(result.askCount).toBe(1);
  });

  it('an apparently-optional recognized field with no policy is fully auto-denied, not asked', async () => {
    // name's fieldType baseline is 'ask', but "optional fields are blocked
    // by default" wins when the field instance itself is optional.
    const result = await computeAutoApply(
      'https://example.com',
      form([field('firstName', { required: false, apparentlyRequired: false })]),
      baseContext,
    );
    expect(result.fullyResolved).toBe(true);
    expect(result.deniedFields).toEqual(['firstName']);
  });

  it('is not fullyResolved when a form has no recognized fields at all', async () => {
    const result = await computeAutoApply(
      'https://example.com',
      form([field(null, { name: 'message', sensitivity: null, apparentlyRequired: false })]),
      baseContext,
    );
    expect(result.fullyResolved).toBe(false);
    expect(result.askCount).toBe(0);
  });

  it('fully resolves via the baseline alone when the only recognized field is optional', async () => {
    const result = await computeAutoApply(
      'https://example.com',
      form([field('phone', { required: false, apparentlyRequired: false })]),
      baseContext,
    );

    expect(result.fullyResolved).toBe(true);
    expect(result.deniedFields).toEqual(['phone']);
    expect(result.fills).toEqual([]);
  });

  it('discloses a field with a global "real" policy when PersonalData has a value', async () => {
    // the opt-in; without it the value waits for a click (tested below)
    const context = {
      ...baseContext,
      autoFillReal: true,
      policies: [
        {
          scope: { kind: 'global' as const },
          fieldType: 'firstName' as const,
          action: 'real' as const,
        },
      ],
      personalData: { firstName: 'Ícaro' } as PersonalData,
    };
    const result = await computeAutoApply(
      'https://example.com',
      form([field('firstName')]),
      context,
    );

    expect(result.fullyResolved).toBe(true);
    expect(result.fills).toMatchObject([{ responseType: 'real', value: 'Ícaro' }]);
    expect(result.pendingClickCount).toBe(0);
  });

  it('treats a "real" policy with nothing on file as denied, not as a crash', async () => {
    const context = {
      ...baseContext,
      policies: [
        {
          scope: { kind: 'global' as const },
          fieldType: 'firstName' as const,
          action: 'real' as const,
        },
      ],
      personalData: {} as PersonalData, // no name set
    };
    const result = await computeAutoApply(
      'https://example.com',
      form([field('firstName')]),
      context,
    );

    expect(result.fullyResolved).toBe(true);
    expect(result.deniedFields).toEqual(['firstName']);
    expect(result.fills).toEqual([]);
  });

  it('is not fullyResolved when even one recognized field still needs "ask"', async () => {
    const context = {
      ...baseContext,
      policies: [
        {
          scope: { kind: 'global' as const },
          fieldType: 'phone' as const,
          action: 'deny' as const,
        },
        // name has no rule -> baseline 'ask'
      ],
    };
    const result = await computeAutoApply(
      'https://example.com',
      form([field('phone'), field('firstName')]),
      context,
    );

    expect(result.fullyResolved).toBe(false);
    expect(result.askCount).toBe(1);
  });

  it('a global "real" rule for nationalId is clamped to "ask" via resolvePolicy, so the form is not fullyResolved', async () => {
    const context = {
      ...baseContext,
      policies: [
        {
          scope: { kind: 'global' as const },
          fieldType: 'nationalId' as const,
          action: 'real' as const,
        },
      ],
      personalData: { nationalId: '123.456.789-00' } as PersonalData,
    };
    const result = await computeAutoApply(
      'https://example.com',
      form([field('nationalId')]),
      context,
    );

    expect(result.fullyResolved).toBe(false);
    expect(result.askCount).toBe(1);
  });

  it('high-trust safe mode forces every field to "ask", overriding a matching policy', async () => {
    const context = {
      ...baseContext,
      policies: [
        {
          scope: { kind: 'global' as const },
          fieldType: 'phone' as const,
          action: 'deny' as const,
        },
      ],
      isHighTrustOrigin: true,
    };
    const result = await computeAutoApply('https://gov.example', form([field('phone')]), context);

    expect(result.fullyResolved).toBe(false);
    expect(result.askCount).toBe(1);
  });

  // Phase 5 M6 -- confirms the deterministic-Synthetic derivation (ADR-016)
  // is actually reachable through the real automatic-apply path, not just
  // exercised directly against syntheticGenerator.ts in isolation.
  it('a global "synthetic" policy discloses the same email token on repeated calls for the same origin', async () => {
    const context = {
      ...baseContext,
      policies: [
        {
          scope: { kind: 'global' as const },
          fieldType: 'email' as const,
          action: 'synthetic' as const,
        },
      ],
    };
    const first = await computeAutoApply('https://example.com', form([field('email')]), context);
    const second = await computeAutoApply('https://example.com', form([field('email')]), context);

    expect(first.fullyResolved).toBe(true);
    expect(first.fills).toHaveLength(1);
    expect(first.fills).toEqual(second.fills);
  });

  const mixed = {
    ...baseContext,
    policies: (
      [
        ['firstName', 'real'],
        ['email', 'synthetic'],
        ['phone', 'synthetic'],
      ] as const
    ).map(([fieldType, action]) => ({ scope: { kind: 'global' as const }, fieldType, action })),
    personalData: { firstName: 'Ícaro', phone: '11999990000' } as PersonalData,
  };
  const mixedForm = form([field('firstName'), field('email'), field('phone')]);

  it('holds a real value back for a click while fake values fill', async () => {
    const result = await computeAutoApply('https://example.com', mixedForm, mixed);

    expect(result.fullyResolved).toBe(true);
    expect(result.pendingClickCount).toBe(1);
    expect(result.fills.map((f) => f.fieldTypes)).toEqual([['email'], ['phone']]);
    expect(result.fills.map((f) => f.value)).not.toContain('Ícaro');
    expect(result.deniedFields).toEqual([]);
  });

  it('fills the real value too once the user opted in', async () => {
    const result = await computeAutoApply('https://example.com', mixedForm, {
      ...mixed,
      autoFillReal: true,
    });

    expect(result.pendingClickCount).toBe(0);
    expect(result.fills.map((f) => f.fieldTypes)).toEqual([['firstName'], ['email'], ['phone']]);
  });

  it('fills a fake national ID under a "synthetic" rule, never the saved one', async () => {
    const result = await computeAutoApply('https://example.com', form([field('nationalId')]), {
      ...baseContext,
      autoFillReal: true,
      policies: [{ scope: { kind: 'global' }, fieldType: 'nationalId', action: 'synthetic' }],
      personalData: { nationalId: '52998224725' } as PersonalData,
    });

    expect(result.fills.map((f) => f.value)).toEqual([expect.stringMatching(/^000\./)]);
  });

  it('keeps a real national ID on "ask" even with the real opt-in', async () => {
    const result = await computeAutoApply('https://example.com', form([field('nationalId')]), {
      ...baseContext,
      autoFillReal: true,
      policies: [{ scope: { kind: 'global' }, fieldType: 'nationalId', action: 'real' }],
      personalData: { nationalId: '123' } as PersonalData,
    });

    expect(result.fullyResolved).toBe(false);
    expect(result.fills).toEqual([]);
  });
});
