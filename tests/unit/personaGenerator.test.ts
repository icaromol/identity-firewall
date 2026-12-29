import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { deleteRecords } from '../../background/policy/submissions';
import { exportVaultBackup, openBackup } from '../../background/vault/export';
import { importBackup, listDivergences } from '../../background/vault/importBackup';
import {
  createPersona,
  deletePersona,
  regeneratePersona,
  renamePersona,
  setDefaultPersona,
} from '../../background/vault/personalData/personas';
import { getPersonalData, setPersonalData } from '../../background/vault/personalData/storage';
import { createRootIdentity } from '../../background/vault/setup';
import { itemKey } from '../../background/vault/stamps';
import { readVaultIndex } from '../../background/vault/storage';
import { germany } from '../../shared/persona/de';
import { generatePersonaValues, rand } from '../../shared/persona/generator';
import {
  type Persona,
  type PersonalData,
  PersonalDataPatchSchema,
  PersonaSchema,
} from '../../shared/vault-schema';

const PASSPHRASE = 'correct horse battery staple';
const FILE_PASS = 'backup-passphrase-1234';

const nth = (data: PersonalData, index = 0) => (data.personas ?? [])[index] as Persona;

describe('making up a German identity', () => {
  afterEach(() => vi.restoreAllMocks());

  it('draws every value from the sheet, in the formats a form expects', () => {
    for (let i = 0; i < 200; i++) {
      const values = generatePersonaValues('DE', new Date('2026-12-28T12:00:00Z'));
      expect([...germany.names.female, ...germany.names.male]).toContain(values.firstName);
      expect(germany.names.last).toContain(values.lastName);
      expect(germany.streets).toContain(values.street);
      expect(Number(values.number)).toBeGreaterThanOrEqual(1);
      expect(Number(values.number)).toBeLessThanOrEqual(germany.maxHouseNumber);
      const place = germany.places.find((p) => p.city === values.city);
      expect(place?.region).toBe(values.state);
      expect(place?.postcodes).toContain(values.postalCode);
      expect(values.country).toBe('Deutschland');
      expect(values.company).toMatch(/^\S+ (GmbH|KG|& Partner|UG)$/);
      expect(values.birthDate >= '1951-12-28' && values.birthDate <= '2008-12-28').toBe(true);
      expect(new Date(`${values.birthDate}T00:00:00Z`).toISOString().slice(0, 10)).toBe(
        values.birthDate,
      );
    }
  });

  it('keeps the e-mail on the reserved example.com, in plain letters', () => {
    const { email } = generatePersonaValues('DE');
    expect(email).toMatch(/^[a-z]+\.[a-z]+\.[0-9a-f]{10}@example\.com$/);
  });

  it('only uses the phone numbers reserved for fiction', () => {
    expect(germany.phone.reserved).toBe(true);
    for (let i = 0; i < 200; i++) {
      expect(generatePersonaValues('DE').phone).toMatch(/^\+49 (171 39200|176 040690)\d{2}$/);
    }
  });

  it('takes its randomness from crypto.getRandomValues, never Math.random', () => {
    const secure = vi.spyOn(crypto, 'getRandomValues');
    const weak = vi.spyOn(Math, 'random');
    generatePersonaValues('DE');
    expect(secure).toHaveBeenCalled();
    expect(weak).not.toHaveBeenCalled();
  });

  it('draws again past the last whole multiple, so every number is equally likely', () => {
    const draws = [0xffff_ffff, 7];
    vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
      (array as unknown as Uint32Array)[0] = draws.shift() as number;
      return array;
    });
    expect(rand.integer(3)).toBe(1);
    expect(draws).toEqual([]);
  });

  it('refuses a count it cannot draw from', () => {
    expect(() => rand.integer(0)).toThrow(RangeError);
    expect(() => rand.pick([])).toThrow(RangeError);
  });

  it('makes values the schema accepts, under a name that is not blank', () => {
    const persona = (name: string) => ({
      id: 'p1',
      name,
      country: 'DE',
      values: generatePersonaValues('DE'),
      createdAt: 1,
    });
    expect(() => PersonaSchema.parse(persona('Shopping'))).not.toThrow();
    expect(() => PersonaSchema.parse(persona(' '))).toThrow();
  });
});

const only = async (): Promise<Persona> => {
  const [persona, ...rest] = (await getPersonalData()).personas ?? [];
  expect(rest).toEqual([]);
  return persona as Persona;
};

describe('identities in the vault', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    await createRootIdentity(PASSPHRASE);
  });

  it('creates, renames, regenerates and deletes one, leaving the profile alone', async () => {
    await setPersonalData({ firstName: 'Real' });
    const created = await createPersona(' Shopping ', 'DE');
    const persona = nth(created);
    expect(persona.name).toBe('Shopping');
    expect(persona.country).toBe('DE');
    expect(persona.createdAt).toBeGreaterThan(0);
    expect(created.firstName).toBe('Real');

    const renamed = await renamePersona(persona.id, 'Newsletters');
    expect(renamed.personas).toEqual([{ ...persona, name: 'Newsletters' }]);

    const regenerated = await regeneratePersona(persona.id);
    const fresh = nth(regenerated);
    expect(fresh.id).toBe(persona.id);
    expect(fresh.createdAt).toBe(persona.createdAt);
    expect(fresh.values.email).not.toBe(persona.values.email);
    expect(await getPersonalData()).toEqual(regenerated);

    expect(await deletePersona(persona.id)).toEqual({ firstName: 'Real' });
  });

  it('rejects an empty name and an unknown id', async () => {
    await expect(createPersona('  ', 'DE')).rejects.toThrow();
    await expect(renamePersona('nope', 'Name')).rejects.toThrow('PERSONA_NOT_FOUND');
    await expect(regeneratePersona('nope')).rejects.toThrow('PERSONA_NOT_FOUND');
    await expect(setDefaultPersona('nope')).rejects.toThrow('PERSONA_NOT_FOUND');
  });

  it('keeps the values fixed until regenerated', async () => {
    const { id, values } = nth(await createPersona('Shopping', 'DE'));
    await renamePersona(id, 'Other');
    expect((await only()).values).toEqual(values);
  });

  it('has one optional default, or always asks', async () => {
    await createPersona('A', 'DE');
    const b = nth(await createPersona('B', 'DE'), 1);
    expect((await getPersonalData()).defaultPersonaId).toBeUndefined();

    expect((await setDefaultPersona(b.id)).defaultPersonaId).toBe(b.id);
    expect((await setDefaultPersona(null)).defaultPersonaId).toBeUndefined();

    await setDefaultPersona(b.id);
    expect((await deletePersona(b.id)).defaultPersonaId).toBeUndefined();
  });

  it('cannot be written through the profile', () => {
    const patch = PersonalDataPatchSchema.parse({
      firstName: 'Real',
      personas: [],
      defaultPersonaId: 'p1',
    });
    expect(patch).toEqual({ firstName: 'Real' });
  });

  it('stamps a write and a deletion, so merges can tell them apart', async () => {
    const { id } = nth(await createPersona('Shopping', 'DE'));
    const key = itemKey.persona(id);
    const written = (await readVaultIndex()).stamps?.[key];
    expect(written?.id).toBeTruthy();

    await renamePersona(id, 'Other');
    const renamed = (await readVaultIndex()).stamps?.[key];
    expect(renamed?.id).not.toBe(written?.id);

    await deletePersona(id);
    expect((await readVaultIndex()).stamps?.[key]?.deleted).toBe(true);
  });

  it('keeps the name and the values out of the plain storage', async () => {
    const { values } = nth(await createPersona('Shopping', 'DE'));
    const stored = JSON.stringify(await fakeBrowser.storage.local.get(null));
    expect(stored).not.toContain('Shopping');
    expect(stored).not.toContain(values.email);
  });
});

describe('identities in backups, merges and delete all', () => {
  async function newVault() {
    fakeBrowser.reset();
    await createRootIdentity(PASSPHRASE);
  }

  beforeEach(newVault);

  it('go into a backup and come back out, stamps included', async () => {
    const { id } = nth(await createPersona('Shopping', 'DE'));
    const opened = await openBackup(await exportVaultBackup(FILE_PASS), FILE_PASS);
    expect(opened.personalData.personas?.map((p) => p.name)).toEqual(['Shopping']);
    expect(opened.index.stamps?.[itemKey.persona(id)]?.id).toBeTruthy();
  });

  it('are joined from both vaults on an import, and each keeps its own default', async () => {
    const { id } = nth(await createPersona('Theirs', 'DE'));
    await setDefaultPersona(id);
    const theirs = await exportVaultBackup(FILE_PASS);

    await newVault();
    const mine = nth(await createPersona('Mine', 'DE'));
    await importBackup(theirs, FILE_PASS);

    const merged = await getPersonalData();
    expect(merged.personas?.map((p) => p.name).sort()).toEqual(['Mine', 'Theirs']);
    expect(merged.defaultPersonaId).toBeUndefined();

    await setDefaultPersona(mine.id);
    await importBackup(theirs, FILE_PASS);
    expect((await getPersonalData()).defaultPersonaId).toBe(mine.id);
  });

  it('do not come back from an older backup once deleted or changed', async () => {
    const { id } = nth(await createPersona('Shopping', 'DE'));
    const older = await exportVaultBackup(FILE_PASS);

    await renamePersona(id, 'Renamed');
    await importBackup(older, FILE_PASS);
    expect((await only()).name).toBe('Renamed');
    expect(await listDivergences()).toEqual([]);

    await deletePersona(id);
    await importBackup(older, FILE_PASS);
    expect((await getPersonalData()).personas).toBeUndefined();
  });

  it('list a difference when both vaults changed one', async () => {
    const { id } = nth(await createPersona('Shopping', 'DE'));
    const shared = await exportVaultBackup(FILE_PASS);
    await renamePersona(id, 'Theirs');
    const theirs = await exportVaultBackup(FILE_PASS);

    await newVault();
    await importBackup(shared, FILE_PASS);
    await renamePersona(id, 'Mine');
    await importBackup(theirs, FILE_PASS);

    const [difference, ...rest] = await listDivergences();
    expect(rest).toEqual([]);
    expect(difference?.label).toBe('Identity: Theirs');
    expect(difference?.local).toMatch(/^Mine: /);
    expect(difference?.other).toMatch(/^Theirs: /);
  });

  it('are deleted by delete all records, and an older backup does not bring them back', async () => {
    const { id } = nth(await createPersona('Shopping', 'DE'));
    await setDefaultPersona(id);
    const older = await exportVaultBackup(FILE_PASS);

    await deleteRecords('https://example.com');
    expect((await only()).id).toBe(id);

    await deleteRecords(null);
    const wiped = await getPersonalData();
    expect(wiped.personas).toBeUndefined();
    expect(wiped.defaultPersonaId).toBeUndefined();

    await importBackup(older, FILE_PASS);
    expect((await getPersonalData()).personas).toBeUndefined();
  });
});

describe('the birth date drawn on 29 February', () => {
  afterEach(() => vi.restoreAllMocks());

  it('is never that of someone under 18', () => {
    const day = 86_400_000;
    // The last day of the range, from 28 February 75 years before to 28 February 18 years before.
    const last = (Date.UTC(2010, 1, 28) - Date.UTC(1953, 1, 28)) / day;
    vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
      (array as Uint32Array).fill(last);
      return array;
    });

    const values = generatePersonaValues('US', new Date('2028-02-29T12:00:00Z'));

    expect(values.birthDate).toBe('2010-02-28');
  });
});
