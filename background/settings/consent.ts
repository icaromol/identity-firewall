import { getAppSettings } from './storage';

export class ConsentRequiredError extends Error {
  constructor() {
    super('CONSENT_REQUIRED');
    this.name = 'ConsentRequiredError';
  }
}

export async function assertConsentAccepted(): Promise<void> {
  if (!(await getAppSettings()).consentAccepted) throw new ConsentRequiredError();
}
