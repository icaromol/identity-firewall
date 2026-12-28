// addy.io REST client (https://app.addy.io/docs/).

import { browser } from 'wxt/browser';
import { z } from 'zod';
import { ALIAS_PROVIDER_INFO, providerPermission } from '../../shared/aliasProviders';
import type { AliasProvider } from './provider';

const API = 'https://app.addy.io/api/v1';
const TIMEOUT_MS = 15_000;
// addy.io rejects a longer `filter[search]` with HTTP 422.
const SEARCH_MAX = 50;

const AliasSchema = z.object({
  id: z.string(),
  email: z.string(),
  active: z.boolean(),
  description: z.string().nullable(),
});

const OneAliasSchema = z.object({ data: AliasSchema });
const AliasPageSchema = z.object({
  data: z.array(AliasSchema),
  meta: z.object({ last_page: z.number() }),
});
const AccountSchema = z.object({
  data: z.object({ username: z.string(), subscription: z.string().nullish() }),
});
const DomainOptionsSchema = z.object({ data: z.array(z.string()) });

const STATUS_MESSAGES: Record<number, string> = {
  401: 'addy.io rejected the API key. Connect again with a valid key.',
  403: 'addy.io refused this request for your account.',
  404: 'addy.io does not have this alias in the connected account.',
  429: 'addy.io limit reached (new aliases or requests). Try again later.',
};

async function call(apiKey: string, path: string, init: RequestInit = {}): Promise<unknown> {
  if (!(await browser.permissions.contains(providerPermission('addy')))) {
    throw new Error('Access to app.addy.io is not allowed. Connect addy.io again.');
  }
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(`${API}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) body = response.status === 204 ? null : await response.json();
  } catch {
    // fetch's own error can quote the request's headers, so it is dropped.
    throw new Error('Could not reach addy.io. Check your connection and try again.');
  }
  if (!response.ok) {
    throw new Error(
      STATUS_MESSAGES[response.status] ?? `addy.io returned an error (HTTP ${response.status}).`,
    );
  }
  return body;
}

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new Error('addy.io sent an unexpected response.');
  return parsed.data;
}

const remote = ({ id, email, active }: z.infer<typeof AliasSchema>) => ({ id, email, active });

export const addy: AliasProvider = {
  name: 'addy',
  ...ALIAS_PROVIDER_INFO.addy,

  async checkAccount(apiKey) {
    const { data: account } = parse(AccountSchema, await call(apiKey, '/account-details'));
    const { data: domains } = parse(DomainOptionsSchema, await call(apiKey, '/domain-options'));
    // The username subdomain (you.anonaddy.me): unlimited standard aliases on every plan.
    const own = domains.filter((domain) => domain.startsWith(`${account.username}.`));
    const domain = own.find((d) => d.endsWith('.anonaddy.me')) ?? own[0];
    if (!domain) throw new Error('This addy.io account has no username subdomain for aliases.');
    return { plan: account.subscription ?? 'free', domain };
  },

  async findAlias({ apiKey }, note) {
    const query = new URLSearchParams({
      'filter[search]': note.slice(0, SEARCH_MAX),
      'filter[active]': 'true',
      'page[size]': '100',
    });
    for (let page = 1; ; page++) {
      query.set('page[number]', String(page));
      const { data, meta } = parse(AliasPageSchema, await call(apiKey, `/aliases?${query}`));
      const found = data.find((alias) => alias.active && alias.description === note);
      if (found) return remote(found);
      if (page >= meta.last_page) return null;
    }
  },

  async createAlias({ apiKey, domain }, note) {
    if (!domain) throw new Error('Connect addy.io again: this account has no alias domain saved.');
    const body = JSON.stringify({ domain, description: note, format: 'random_characters' });
    const created = parse(OneAliasSchema, await call(apiKey, '/aliases', { method: 'POST', body }));
    return remote(created.data);
  },

  async getAlias({ apiKey }, id) {
    const found = parse(OneAliasSchema, await call(apiKey, `/aliases/${encodeURIComponent(id)}`));
    return remote(found.data);
  },

  async disableAlias({ apiKey }, id) {
    await call(apiKey, `/active-aliases/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
};
