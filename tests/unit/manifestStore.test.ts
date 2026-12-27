import { expect, it } from 'vitest';
import config from '../../wxt.config';

type Env = { browser: string; manifestVersion: 2 | 3 };
type Manifest = {
  name: string;
  description: string;
  version?: string;
  browser_specific_settings?: {
    gecko: {
      id: string;
      strict_min_version: string;
      data_collection_permissions: { required: string[]; optional: string[] };
    };
  };
};
const build = (env: Env) => (config.manifest as (env: Env) => Manifest)(env);

it('names the extension for the stores', () => {
  for (const env of [
    { browser: 'firefox', manifestVersion: 2 },
    { browser: 'chrome', manifestVersion: 3 },
  ] as const) {
    const manifest = build(env);
    expect(manifest.name).toBe('Identity Firewall');
    expect(manifest.description.length).toBeLessThanOrEqual(132);
    expect(manifest.version).toBeUndefined();
  }
});

it('sets the Firefox id and declares only what addy.io receives', () => {
  const gecko = build({ browser: 'firefox', manifestVersion: 2 }).browser_specific_settings?.gecko;
  expect(gecko?.id).toBe('identity-firewall@icaromol.github.io');
  expect(gecko?.strict_min_version).toBe('140.0');
  expect(gecko?.data_collection_permissions).toEqual({
    required: ['none'],
    optional: ['authenticationInfo', 'browsingActivity'],
  });
});

it('keeps the Firefox settings out of the Chrome build', () => {
  const manifest = build({ browser: 'chrome', manifestVersion: 3 });
  expect(manifest.browser_specific_settings).toBeUndefined();
});
