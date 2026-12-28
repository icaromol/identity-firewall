// SimpleLogin REST client (https://github.com/simple-login/app/blob/master/docs/api.md).

import { browser } from 'wxt/browser';
import { z } from 'zod';
import { ALIAS_PROVIDER_INFO, providerPermission } from '../../shared/aliasProviders';
import type { AliasProvider } from './provider';

const API = 'https://app.simplelogin.io/api';
const TIMEOUT_MS = 15_000;
// GET /api/v2/aliases returns at most this many aliases per page.
const PAGE_SIZE = 20;

const AliasSchema = z.object({
  id: z.number(),
  email: z.string(),
  enabled: z.boolean(),
  note: z.string().nullable(),
});

const AliasPageSchema = z.object({ aliases: z.array(AliasSchema) });
const ToggleSchema = z.object({ enabled: z.boolean() });
const UserInfoSchema = z.object({ is_premium: z.boolean() });

// SimpleLogin's own error text is never shown: it may quote what was sent.
const STATUS_MESSAGES: Record<number, string> = {
  400: 'SimpleLogin refused the request. Your plan may have reached its alias limit.',
  401: 'SimpleLogin rejected the API key. Connect again with a valid key.',
  403: 'SimpleLogin refused this request for your account.',
  404: 'SimpleLogin does not have this alias in the connected account.',
  429: 'SimpleLogin limit reached (new aliases or requests). Try again later.',
};

async function call(apiKey: string, path: string, init: RequestInit = {}): Promise<unknown> {
  if (!(await browser.permissions.contains(providerPermission('simplelogin')))) {
    throw new Error('Access to app.simplelogin.io is not allowed. Connect SimpleLogin again.');
  }
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(`${API}${path}`, {
      ...init,
      headers: {
        Authentication: apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) body = await response.json();
  } catch {
    // fetch's own error can quote the request's headers, so it is dropped.
    throw new Error('Could not reach SimpleLogin. Check your connection and try again.');
  }
  if (!response.ok) {
    throw new Error(
      STATUS_MESSAGES[response.status] ??
        `SimpleLogin returned an error (HTTP ${response.status}).`,
    );
  }
  return body;
}

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new Error('SimpleLogin sent an unexpected response.');
  return parsed.data;
}

const remote = ({ id, email, enabled }: z.infer<typeof AliasSchema>) => ({
  id: String(id),
  email,
  active: enabled,
});

const aliasPath = (id: string) => `/aliases/${encodeURIComponent(id)}`;

const getAlias = async (apiKey: string, id: string) =>
  remote(parse(AliasSchema, await call(apiKey, aliasPath(id))));

export const simpleLogin: AliasProvider = {
  name: 'simplelogin',
  ...ALIAS_PROVIDER_INFO.simplelogin,

  async checkAccount(apiKey) {
    const user = parse(UserInfoSchema, await call(apiKey, '/user_info'));
    return { plan: user.is_premium ? 'premium' : 'free' };
  },

  async findAlias({ apiKey }, note) {
    // POST, since a GET cannot carry the search in its body.
    const body = JSON.stringify({ query: note });
    for (let page = 0; ; page++) {
      const path = `/v2/aliases?page_id=${page}&enabled=true`;
      const reply = await call(apiKey, path, { method: 'POST', body });
      const { aliases } = parse(AliasPageSchema, reply);
      const found = aliases.find((alias) => alias.enabled && alias.note === note);
      if (found) return remote(found);
      if (aliases.length < PAGE_SIZE) return null;
    }
  },

  async createAlias({ apiKey }, note) {
    const body = JSON.stringify({ note });
    const created = parse(
      AliasSchema,
      await call(apiKey, '/alias/random/new', { method: 'POST', body }),
    );
    return remote(created);
  },

  getAlias: ({ apiKey }, id) => getAlias(apiKey, id),

  // The API only toggles, so the state is read first: an alias already
  // disabled is left alone. If it was disabled in between and the toggle turned
  // it back on, the second round turns it off again.
  async disableAlias({ apiKey }, id) {
    for (let round = 0; round < 2; round++) {
      if (!(await getAlias(apiKey, id)).active) return;
      const toggled = await call(apiKey, `${aliasPath(id)}/toggle`, { method: 'POST' });
      if (!parse(ToggleSchema, toggled).enabled) return;
    }
    throw new Error('SimpleLogin did not disable the alias. Press Disable again.');
  },
};
