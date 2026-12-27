// The only host this extension ever calls, and only after the user connects.
export const ADDY_ORIGINS = ['https://app.addy.io/*'];
// The Firefox manifest lists the same two as optional `data_collection_permissions`.
export const ADDY_DATA_COLLECTION = ['authenticationInfo', 'browsingActivity'];
export const ADDY_API = 'https://app.addy.io/api/v1';
export const ADDY_SIGNUP_URL = 'https://app.addy.io/register';
export const ADDY_KEYS_URL = 'https://app.addy.io/settings/api';

// Firefox grants the origin and the data collection together or not at all, so
// one object goes to `permissions.request`, `contains` and `remove`. Read at
// call time: wxt.config.ts imports this file outside a build.
export function addyPermission(): { origins: string[]; data_collection?: string[] } {
  return import.meta.env.BROWSER === 'firefox'
    ? { origins: ADDY_ORIGINS, data_collection: ADDY_DATA_COLLECTION }
    : { origins: ADDY_ORIGINS };
}
