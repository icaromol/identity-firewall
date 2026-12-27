import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { classifyField, withCustomFields } from '../../background/firewall/classifier';
import {
  handleGetPendingRequest,
  handleSubmitFieldDecisions,
} from '../../background/firewall/handler';
import { handleFormDetected } from '../../background/formDetection/handler';
import { computeAutoApply } from '../../background/policy/autoApply';
import { setPolicy } from '../../background/policy/storage';
import { exportVaultBackup, openBackup } from '../../background/vault/export';
import {
  conflictId,
  mergeVaults,
  resolveConflicts,
  type VaultSnapshot,
} from '../../background/vault/merge';
import {
  deleteCustomField,
  getPersonalData,
  saveCustomField,
} from '../../background/vault/personalData/storage';
import { createRootIdentity } from '../../background/vault/setup';
import { codeKeyOf, itemKey } from '../../background/vault/stamps';
import { readVaultIndex } from '../../background/vault/storage';
import type { ClassifiedForm, DetectedField, FormDetectedMessage } from '../../shared/messages';
import type { CustomField, PersonalData } from '../../shared/vault-schema';

const PASSPHRASE = 'correct horse battery staple';
const noTabCtx = { sender: {} } as Parameters<typeof handleFormDetected>[1];

function detected(overrides: Partial<DetectedField> = {}): DetectedField {
  return {
    tagName: 'input',
    type: 'text',
    name: null,
    id: null,
    required: true,
    autocomplete: null,
    ...overrides,
  };
}

function formOf(...fields: DetectedField[]): ClassifiedForm {
  return {
    formIndex: 0,
    action: null,
    method: null,
    fields: fields.map(classifyField),
  };
}

const passport: CustomField = { id: 'c1', label: 'Passport number', value: 'X1234567' };
const mother: CustomField = { id: 'c2', label: "Mother's name", value: 'Maria' };

describe('storing custom fields', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    await createRootIdentity(PASSPHRASE);
  });

  it('creates, edits and deletes a field, leaving the profile fields alone', async () => {
    const created = await saveCustomField({ label: ' Passport number ', value: 'X1' });
    const id = created.customFields?.[0]?.id as string;
    expect(created.customFields).toEqual([{ id, label: 'Passport number', value: 'X1' }]);

    const edited = await saveCustomField({ id, label: 'Passport no.', value: 'X2' });
    expect(edited.customFields).toEqual([{ id, label: 'Passport no.', value: 'X2' }]);
    expect(await getPersonalData()).toEqual(edited);

    const deleted = await deleteCustomField(id);
    expect(deleted).toEqual({});
    expect(await getPersonalData()).toEqual({});
  });

  it('rejects an empty label or value, a repeated label and an unknown id', async () => {
    await saveCustomField({ label: 'Passport', value: 'X1' });
    await expect(saveCustomField({ label: '  ', value: 'x' })).rejects.toThrow();
    await expect(saveCustomField({ label: 'Visa', value: '' })).rejects.toThrow();
    await expect(saveCustomField({ label: 'passport', value: 'X2' })).rejects.toThrow(/already/);
    await expect(saveCustomField({ id: 'nope', label: 'Visa', value: 'V' })).rejects.toThrow();
  });

  it('stamps a write and a deletion, so merges and backups can tell them apart', async () => {
    const { customFields } = await saveCustomField({ label: 'Passport', value: 'X1' });
    const key = itemKey.custom(customFields?.[0]?.id as string);
    const written = (await readVaultIndex()).stamps?.[key];
    expect(written?.deleted).toBeUndefined();
    expect(written?.id).toBeTruthy();

    await deleteCustomField(customFields?.[0]?.id as string);
    const after = (await readVaultIndex()).stamps?.[key];
    expect(after?.deleted).toBe(true);
    expect(after?.at).toBeGreaterThan(written?.at ?? 0);
  });

  it('keeps the value out of the plain storage', async () => {
    await saveCustomField({ label: 'Passport', value: 'SECRET-PASSPORT-VALUE' });
    const stored = JSON.stringify(await fakeBrowser.storage.local.get(null));
    expect(stored).not.toContain('SECRET-PASSPORT-VALUE');
    expect(stored).not.toContain('Passport');
  });

  it('goes into a backup and comes back out, stamps included', async () => {
    await saveCustomField({ label: 'Passport', value: 'X1' });
    const bundle = await exportVaultBackup('backup passphrase');
    const opened = await openBackup(bundle, 'backup passphrase');
    expect(opened.personalData.customFields?.map((f) => f.label)).toEqual(['Passport']);
    const key = itemKey.custom(opened.personalData.customFields?.[0]?.id as string);
    expect(opened.index.stamps?.[key]?.id).toBeTruthy();
  });
});

describe('matching a form field to a custom field', () => {
  it('matches by the page label, the name or the id, ignoring case and punctuation', () => {
    const form = formOf(
      detected({ name: 'q1', label: 'PASSPORT Number' }),
      detected({ name: 'passport-number' }),
      detected({ id: 'passport_number_2' }),
      detected({ name: 'visa' }),
    );
    const matched = withCustomFields(form, [passport]).fields.map((f) => f.customField?.id);
    expect(matched).toEqual(['c1', 'c1', 'c1', undefined]);
  });

  it('matches a label with an apostrophe against the same words', () => {
    const form = formOf(detected({ id: 'mother_name' }));
    expect(withCustomFields(form, [mother]).fields[0]?.customField).toEqual({
      id: 'c2',
      label: "Mother's name",
    });
  });

  it('prefers the custom field over the profile field the page name suggests', () => {
    const form = formOf(detected({ id: 'mother_name' }));
    expect(form.fields[0]?.fieldType).toBe('firstName');
    const [field] = withCustomFields(form, [mother]).fields;
    expect(field?.fieldType).toBeNull();
    expect(field?.parts).toBeUndefined();
    expect(field?.sensitivity).toBe('sensitive');
  });

  it('takes the longest matching label', () => {
    const short: CustomField = { id: 's', label: 'Passport', value: 'v' };
    const form = formOf(detected({ name: 'passport_number' }));
    expect(withCustomFields(form, [short, passport]).fields[0]?.customField?.id).toBe('c1');
  });

  it('never matches a password, hidden or checkbox field', () => {
    const form = formOf(
      detected({ type: 'password', name: 'passport_number' }),
      detected({ type: 'hidden', name: 'passport_number' }),
      detected({ type: 'checkbox', name: 'passport_number' }),
    );
    expect(withCustomFields(form, [passport]).fields.some((f) => f.customField)).toBe(false);
  });

  it('leaves the form alone when there are no custom fields', () => {
    const form = formOf(detected({ name: 'passport_number' }));
    expect(withCustomFields(form, [])).toBe(form);
  });
});

describe('a custom field is never chosen automatically', () => {
  const context = {
    policies: [],
    personalData: { customFields: [passport] } as PersonalData,
    isHighTrustOrigin: false,
    aliasProviderConfigured: false,
    siteAlias: null,
    autoFillReal: true,
    rootSecret: new Uint8Array(32).fill(7),
  };

  it('always asks, even when the user allows real values to fill automatically', async () => {
    const form = withCustomFields(formOf(detected({ name: 'passport_number' })), [passport]);
    const result = await computeAutoApply('https://example.com', form, context);
    expect(result.fullyResolved).toBe(false);
    expect(result.askCount).toBe(1);
    expect(result.fills).toEqual([]);
  });

  it('holds back a whole form that also has an otherwise automatic field', async () => {
    const form = withCustomFields(
      formOf(detected({ name: 'passport_number' }), detected({ type: 'tel', name: 'phone' })),
      [passport],
    );
    const result = await computeAutoApply('https://example.com', form, {
      ...context,
      personalData: { ...context.personalData, phone: '+1 555' },
      policies: [{ scope: { kind: 'global' }, fieldType: 'phone', action: 'real' }],
    });
    expect(result.fullyResolved).toBe(false);
    expect(result.fills).toEqual([]);
  });
});

describe('answering a custom field', () => {
  const origin = 'https://example.com';
  const message = (): FormDetectedMessage => ({
    type: 'FORM_DETECTED',
    payload: {
      origin,
      url: `${origin}/apply`,
      detectedAt: 1000,
      forms: [
        {
          formIndex: 0,
          action: null,
          method: null,
          fields: [
            detected({ name: 'passport_number' }),
            detected({ type: 'email', name: 'email' }),
          ],
        },
      ],
    },
  });

  beforeEach(async () => {
    fakeBrowser.reset();
    await createRootIdentity(PASSPHRASE);
    vi.spyOn(fakeBrowser.tabs, 'get').mockResolvedValue({ url: `${origin}/apply` } as never);
  });

  const fill = () =>
    vi
      .spyOn(fakeBrowser.tabs, 'sendMessage')
      .mockImplementation(async (_tab, sent) =>
        Object.keys((sent as { payload: { values: object } }).payload.values),
      );

  it('offers Real and Deny only, and a form detected while locked still gets it later', async () => {
    await handleFormDetected(message(), noTabCtx);
    // Detected before the field existed: the pending request still matches it.
    const { customFields } = await saveCustomField({ label: 'Passport number', value: 'X1' });
    const id = customFields?.[0]?.id as string;

    const pending = await handleGetPendingRequest({
      type: 'GET_PENDING_REQUEST',
      payload: { origin },
    });
    expect(pending.forms[0]?.fields[0]?.customField?.id).toBe(id);
    expect(pending.availableCustomResponses['0:0:passport_number']).toEqual(['real', 'deny']);
  });

  it('fills the value after a Real decision and records the label, never the value', async () => {
    const { customFields } = await saveCustomField({ label: 'Passport number', value: 'X1' });
    await handleFormDetected(message(), noTabCtx);
    const sendMessage = fill();

    const result = await handleSubmitFieldDecisions({
      type: 'SUBMIT_FIELD_DECISIONS',
      payload: {
        origin,
        tabId: 7,
        formIndex: 0,
        decisions: { '0:passport_number': 'real' },
        customFieldIds: { '0:passport_number': customFields?.[0]?.id as string },
      },
    });

    expect(result.resolvedValues).toEqual({ '0:passport_number': 'X1' });
    expect(sendMessage).toHaveBeenCalledWith(7, {
      type: 'AUTOFILL_FIELDS',
      payload: {
        formIndex: 0,
        values: { '0:passport_number': 'X1' },
        userClicked: true,
        origin,
      },
    });
    const { privacyLedger } = await readVaultIndex();
    expect(privacyLedger.at(-1)?.customFields).toEqual(['Passport number']);
    expect(JSON.stringify(privacyLedger)).not.toContain('X1');
    expect(customFields).toHaveLength(1);
  });

  it('fills nothing for Deny or no decision', async () => {
    await saveCustomField({ label: 'Passport number', value: 'X1' });
    await handleFormDetected(message(), noTabCtx);
    const sendMessage = fill();

    const result = await handleSubmitFieldDecisions({
      type: 'SUBMIT_FIELD_DECISIONS',
      payload: { origin, tabId: 7, formIndex: 0, decisions: { '0:passport_number': 'deny' } },
    });
    expect(result.resolvedValues).toEqual({});
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('refuses Synthetic and Alias, and a Real for a field deleted since', async () => {
    const { customFields } = await saveCustomField({ label: 'Passport number', value: 'X1' });
    await handleFormDetected(message(), noTabCtx);
    fill();
    for (const decision of ['synthetic', 'alias'] as const) {
      await expect(
        handleSubmitFieldDecisions({
          type: 'SUBMIT_FIELD_DECISIONS',
          payload: {
            origin,
            tabId: 7,
            formIndex: 0,
            decisions: { '0:passport_number': decision },
            customFieldIds: { '0:passport_number': customFields?.[0]?.id as string },
          },
        }),
      ).rejects.toThrow();
    }

    await deleteCustomField(customFields?.[0]?.id as string);
    expect(
      await handleSubmitFieldDecisions({
        type: 'SUBMIT_FIELD_DECISIONS',
        payload: {
          origin,
          tabId: 7,
          formIndex: 0,
          decisions: { '0:passport_number': 'real' },
          customFieldIds: { '0:passport_number': customFields?.[0]?.id as string },
        },
      }),
    ).toEqual({ resolvedValues: {}, changed: true });
  });

  it('is not changed by a global rule for the profile field it resembles', async () => {
    await setPolicy({ scope: { kind: 'global' }, fieldType: 'firstName', action: 'real' });
    await saveCustomField({ label: "Mother's name", value: 'Maria' });
    const detectedMother: FormDetectedMessage = message();
    detectedMother.payload.forms[0]?.fields.splice(0, 1, detected({ id: 'mother_name' }));
    await handleFormDetected(detectedMother, noTabCtx);

    const pending = await handleGetPendingRequest({
      type: 'GET_PENDING_REQUEST',
      payload: { origin },
    });
    expect(pending.forms[0]?.fields[0]?.fieldType).toBeNull();
    expect(pending.resolvedActions['0:0:mother_name']).toBeUndefined();
  });
});

describe('merging custom fields', () => {
  const snapshot = (
    customFields: CustomField[],
    stamps: VaultSnapshot['index']['stamps'],
  ): VaultSnapshot => ({
    index: {
      schemaVersion: 1,
      rootIdentity: { rootSecretB64: 'AAAA', createdAt: 0 },
      serviceIdentities: {},
      aliasProviderConfig: { provider: 'none' },
      policies: [],
      defaultBehaviour: 'aliasAndFake',
      privacyLedger: [],
      submissionHistory: [],
      highTrustOrigins: [],
      stamps,
    },
    personalData: customFields.length > 0 ? { customFields } : {},
    sitePayloads: {},
    conflicts: [],
    fixedAppSaltB64: 'salt',
  });
  const written = (field: CustomField, at: number, id = `${field.id}-${at}`) => ({
    [itemKey.custom(field.id)]: { at, id },
  });

  it('keeps the fields of both sides', () => {
    const merged = mergeVaults(
      snapshot([passport], written(passport, 1)),
      snapshot([mother], written(mother, 2)),
    );
    expect(merged.personalData.customFields?.map((f) => f.id).sort()).toEqual(['c1', 'c2']);
    expect(merged.conflicts).toEqual([]);
  });

  it('carries a deletion to the side that still has the field, when the deletion is newer', () => {
    const merged = mergeVaults(
      snapshot([passport], written(passport, 1)),
      snapshot([], { [itemKey.custom('c1')]: { at: 5, deleted: true } }),
    );
    expect(merged.personalData.customFields).toBeUndefined();
    expect(merged.index.stamps?.[itemKey.custom('c1')]?.deleted).toBe(true);
  });

  it('keeps a field written after the deletion', () => {
    const merged = mergeVaults(
      snapshot([passport], written(passport, 9)),
      snapshot([], { [itemKey.custom('c1')]: { at: 5, deleted: true } }),
    );
    expect(merged.personalData.customFields).toEqual([passport]);
  });

  it('raises a difference when the value differs, and resolves it either way', () => {
    const other = { ...passport, value: 'Z9' };
    const merged = mergeVaults(
      snapshot([passport], written(passport, 1)),
      snapshot([other], written(other, 2)),
    );
    expect(merged.personalData.customFields).toEqual([passport]);
    expect(merged.conflicts).toHaveLength(1);
    expect(merged.conflicts[0]?.item).toEqual({ type: 'custom', value: other });

    const resolved = resolveConflicts(
      merged,
      merged.conflicts.map((c) => conflictId(c, codeKeyOf(merged.index))),
      'other',
    );
    expect(resolved.personalData.customFields).toEqual([other]);
    expect(resolved.conflicts).toEqual([]);
  });

  it('is the same merge when repeated', () => {
    const a = snapshot([passport], written(passport, 1));
    const b = snapshot([mother], written(mother, 2));
    const once = mergeVaults(a, b);
    expect(mergeVaults(once, b).personalData).toEqual(once.personalData);
  });
});
