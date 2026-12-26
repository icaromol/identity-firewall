import { describe, expect, it } from 'vitest';
import { getAutoSafeModeReason } from '../../../../shared/autoSafeMode';

describe('getAutoSafeModeReason', () => {
  it.each([
    'https://www.gov.br',
    'https://sso.acesso.gov.br',
    'https://www.tjsp.jus.br',
    'https://www.defesa.mil.br',
    'https://www.irs.gov',
    'https://www.army.mil',
    'https://www.stf.jus',
    'https://www.gov.uk',
    'https://www.gob.mx',
    'https://www.impots.gouv.fr',
    'https://GOV.BR:8443',
    'https://www.gov.br.',
  ])('flags %s as government', (origin) => {
    expect(getAutoSafeModeReason(origin)).toBe('government');
  });

  it.each([
    'https://www.itau.b.br',
    'https://login.something.bank',
    'https://www.paypal.com',
    'https://paypal.com',
    'https://secure.chase.com',
    'https://www.nubank.com.br',
  ])('flags %s as financial', (origin) => {
    expect(getAutoSafeModeReason(origin)).toBe('financial');
  });

  it.each([
    'https://gov.example.com',
    'https://mygov.com',
    'https://bank.example.com',
    'https://example.com',
    'https://notpaypal.com',
    'https://paypal.com.evil.example',
    'https://gov.com',
    'https://example.gov.example',
    'https://b.br.example.com',
    'http://localhost:5173',
    'http://127.0.0.1:3000',
  ])('does not flag %s', (origin) => {
    expect(getAutoSafeModeReason(origin)).toBeNull();
  });
});
