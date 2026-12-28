export const CONNECTABLE_PROVIDERS = ['addy', 'simplelogin'] as const;
export type ConnectableProvider = (typeof CONNECTABLE_PROVIDERS)[number];

export interface ProviderInfo {
  label: string;
  host: string;
  // The only hosts the provider is called on, and only after the user connects.
  origins: string[];
  // The Firefox manifest lists the same as optional `data_collection_permissions`.
  dataCollection: string[];
  signupUrl: string;
  keysUrl: string;
  // Plain sentences shown in the connect box.
  linkability: string;
  rules: string;
}

export const ALIAS_PROVIDER_INFO: Record<ConnectableProvider, ProviderInfo> = {
  addy: {
    label: 'addy.io',
    host: 'app.addy.io',
    origins: ['https://app.addy.io/*'],
    dataCollection: ['authenticationInfo', 'browsingActivity'],
    signupUrl: 'https://app.addy.io/register',
    keysUrl: 'https://app.addy.io/settings/api',
    linkability: 'Aliases use your username subdomain, so sites can link them to each other by it.',
    rules:
      "Don't mark forwarded e-mails as spam (disable the alias instead) and keep only one free account per person. addy.io may close accounts for either.",
  },
  simplelogin: {
    label: 'SimpleLogin',
    host: 'app.simplelogin.io',
    origins: ['https://app.simplelogin.io/*'],
    dataCollection: ['authenticationInfo', 'browsingActivity'],
    signupUrl: 'https://app.simplelogin.io/auth/register',
    keysUrl: 'https://app.simplelogin.io/dashboard/api_key',
    linkability: 'New aliases use the domain set in your SimpleLogin account.',
    rules:
      "The free plan stops at 10 aliases: past that, creating one fails. Don't mark forwarded e-mails as spam; disable the alias instead.",
  },
};

export const isConnectable = (name: string): name is ConnectableProvider =>
  (CONNECTABLE_PROVIDERS as readonly string[]).includes(name);

// A stored name may belong to a provider this build does not have.
export const providerLabel = (name: string): string =>
  isConnectable(name) ? ALIAS_PROVIDER_INFO[name].label : name;

export const ALIAS_ORIGINS = CONNECTABLE_PROVIDERS.flatMap(
  (name) => ALIAS_PROVIDER_INFO[name].origins,
);
export const ALIAS_DATA_COLLECTION = [
  ...new Set(CONNECTABLE_PROVIDERS.flatMap((name) => ALIAS_PROVIDER_INFO[name].dataCollection)),
];

// Firefox grants the origin and the data collection together or not at all, so
// one object goes to `permissions.request`, `contains` and `remove`. Read at
// call time: wxt.config.ts imports this file outside a build.
export function providerPermission(name: ConnectableProvider): {
  origins: string[];
  data_collection?: string[];
} {
  const { origins, dataCollection } = ALIAS_PROVIDER_INFO[name];
  return import.meta.env.BROWSER === 'firefox'
    ? { origins, data_collection: dataCollection }
    : { origins };
}
