// The part of SimpleLogin's API the extension uses, answered for the fake
// service in fakeAddy.mjs. One account; `KEY` is the only valid API key.

export const KEY = 'sl_test_fake_key_123';
export const SIMPLELOGIN_ALIAS = 'quiet_river_42@aleeas.example';

export function createFakeSimpleLogin() {
  const fake = { calls: [] };
  let alias = null;

  fake.handle = (request, body, reply) => {
    const { pathname } = new URL(request.url, 'https://app.simplelogin.io');
    const call = `${request.method} ${pathname.replace('/api', '')}`;
    fake.calls.push(call);
    if (request.headers.authentication !== KEY) return reply(401, {});
    if (call === 'GET /user_info') return reply(200, { is_premium: false });
    if (call === 'POST /v2/aliases') return reply(200, { aliases: alias ? [alias] : [] });
    if (call === 'POST /alias/random/new') {
      alias = { id: 7, email: SIMPLELOGIN_ALIAS, enabled: true, note: JSON.parse(body).note };
      return reply(201, alias);
    }
    if (call === 'GET /aliases/7' && alias) return reply(200, alias);
    if (call === 'POST /aliases/7/toggle' && alias) {
      alias.enabled = !alias.enabled;
      return reply(200, { enabled: alias.enabled });
    }
    return reply(404, {});
  };
  return fake;
}
