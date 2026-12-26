// addy.io REST client (https://app.addy.io/docs/). Error messages reach the UI
// and the dev log, so none of them may carry the API key or a response body.

import { browser } from 'wxt/browser';
import { z } from 'zod';
import { ADDY_API, ADDY_PERMISSION } from '../../shared/addy';

const TIMEOUT_MS = 15_000;
// addy.io rejects a longer `filter[search]` with HTTP 422.
const SEARCH_MAX = 50;

const AliasSchema = z.object({
  id: z.string(),
  email: z.string(),
  active: z.boolean(),
  description: z.string().nullable(),
});
export type AddyAlias = z.infer<typeof AliasSchema>;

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
  if (!(await browser.permissions.contains(ADDY_PERMISSION))) {
    throw new Error('Access to app.addy.io is not allowed. Connect addy.io again.');
  }
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(`${ADDY_API}${path}`, {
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

export async function getAccount(apiKey: string): Promise<{ plan: string; domain: string }> {
  const { data: account } = parse(AccountSchema, await call(apiKey, '/account-details'));
  const { data: domains } = parse(DomainOptionsSchema, await call(apiKey, '/domain-options'));
  // The username subdomain (you.anonaddy.me): unlimited standard aliases on every plan.
  const own = domains.filter((domain) => domain.startsWith(`${account.username}.`));
  const domain = own.find((d) => d.endsWith('.anonaddy.me')) ?? own[0];
  if (!domain) throw new Error('This addy.io account has no username subdomain for aliases.');
  return { plan: account.subscription ?? 'free', domain };
}

// An alias this extension created earlier but never got to save (the reply was
// lost, or the vault locked in between), so a retry does not make a second one.
export async function findAlias(apiKey: string, description: string): Promise<AddyAlias | null> {
  const query = new URLSearchParams({
    'filter[search]': description.slice(0, SEARCH_MAX),
    'filter[active]': 'true',
    'page[size]': '100',
  });
  for (let page = 1; ; page++) {
    query.set('page[number]', String(page));
    const { data, meta } = parse(AliasPageSchema, await call(apiKey, `/aliases?${query}`));
    const found = data.find((alias) => alias.active && alias.description === description);
    if (found) return found;
    if (page >= meta.last_page) return null;
  }
}

export async function createAlias(
  apiKey: string,
  domain: string,
  description: string,
): Promise<AddyAlias> {
  const body = JSON.stringify({ domain, description, format: 'random_characters' });
  return parse(OneAliasSchema, await call(apiKey, '/aliases', { method: 'POST', body })).data;
}

export async function getAlias(apiKey: string, id: string): Promise<AddyAlias> {
  return parse(OneAliasSchema, await call(apiKey, `/aliases/${encodeURIComponent(id)}`)).data;
}

export async function deactivateAlias(apiKey: string, id: string): Promise<void> {
  await call(apiKey, `/active-aliases/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
