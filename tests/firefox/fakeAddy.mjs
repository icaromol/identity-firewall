// A fake addy.io and SimpleLogin for a real Firefox: a local proxy answers TLS
// for their two hosts with a throwaway certificate and refuses every other
// host, so no test can reach the real services.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createFakeSimpleLogin } from './fakeSimpleLogin.mjs';

const HOSTS = ['app.addy.io:443', 'app.simplelogin.io:443'];

export const ALIAS = 'x1@tester.anonaddy.me';

function certificate() {
  const dir = mkdtempSync(path.join(tmpdir(), 'fake-addy-'));
  const key = path.join(dir, 'key.pem');
  const cert = path.join(dir, 'cert.pem');
  const args = 'req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=app.addy.io'.split(' ');
  execFileSync('openssl', [...args, '-keyout', key, '-out', cert], { stdio: 'ignore' });
  const pair = { key: readFileSync(key), cert: readFileSync(cert) };
  rmSync(dir, { recursive: true });
  return pair;
}

export async function startFakeAddy() {
  // `createStatus` is what POST /aliases answers; 201 creates the alias.
  const addy = { calls: [], createStatus: 201, simpleLogin: createFakeSimpleLogin() };
  const aliases = [];

  const api = createHttpsServer(certificate(), async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    const reply = (status, json) => {
      response.writeHead(status, {
        'Content-Type': 'application/json',
      });
      response.end(JSON.stringify(json));
    };
    if (request.headers.host === 'app.simplelogin.io') {
      return addy.simpleLogin.handle(request, body, reply);
    }
    const call = `${request.method} ${new URL(request.url, 'https://app.addy.io').pathname.replace('/api/v1', '')}`;
    addy.calls.push(call);
    if (call === 'GET /account-details') {
      return reply(200, { data: { username: 'tester', subscription: 'free' } });
    }
    if (call === 'GET /domain-options') return reply(200, { data: ['tester.anonaddy.me'] });
    if (call === 'GET /aliases') return reply(200, { data: aliases, meta: { last_page: 1 } });
    if (call === 'POST /aliases' && addy.createStatus === 201) {
      const { description } = JSON.parse(body);
      const alias = { id: `id-${aliases.length + 1}`, email: ALIAS, active: true, description };
      aliases.push(alias);
      return reply(201, { data: alias });
    }
    return reply(call === 'POST /aliases' ? addy.createStatus : 404, {});
  });
  await new Promise((resolve) => api.listen(0, '127.0.0.1', resolve));

  const proxy = createHttpServer((_request, response) => response.writeHead(403).end());
  const sockets = new Set();
  proxy.on('connect', (request, client, head) => {
    client.on('error', () => {});
    if (!HOSTS.includes(request.url)) return client.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    const upstream = connect(api.address().port, '127.0.0.1', () => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      upstream.write(head);
      upstream.pipe(client).pipe(upstream);
    });
    upstream.on('error', () => client.destroy());
    sockets.add(client).add(upstream);
  });
  await new Promise((resolve) => proxy.listen(0, '127.0.0.1', resolve));

  addy.proxyPort = proxy.address().port;
  addy.close = () => {
    for (const socket of sockets) socket.destroy();
    proxy.close();
    api.closeAllConnections();
    api.close();
  };
  return addy;
}
