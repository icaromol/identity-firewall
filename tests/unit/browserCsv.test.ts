import { describe, expect, it } from 'vitest';
import { MAX_CSV_BYTES, MAX_CSV_ROWS, parseBrowserCsv } from '../../shared/browserCsv';

const CHROMIUM_HEADER = 'name,url,username,password,note';
const FIREFOX_HEADER =
  '"url","username","password","httpRealm","formActionOrigin","guid","timeCreated","timeLastUsed","timePasswordChanged"';

describe('parseBrowserCsv: Chromium', () => {
  it('reads logins with a normalized origin and no change date', () => {
    const result = parseBrowserCsv(
      `${CHROMIUM_HEADER}\nExample,https://Example.com:443/login?a=1,ana,s3cret,\n`,
    );
    expect(result).toEqual({
      source: 'chromium',
      logins: [
        { origin: 'https://example.com', username: 'ana', password: 's3cret', changedAt: null },
      ],
      skipped: [],
    });
  });

  it('accepts a header without note and name, in any case, after a BOM', () => {
    const result = parseBrowserCsv(
      '\uFEFFURL,Username,PASSWORD\r\nhttp://localhost:5173/,bob,pw\r\n',
    );
    expect(result.source).toBe('chromium');
    expect(result.logins).toEqual([
      { origin: 'http://localhost:5173', username: 'bob', password: 'pw', changedAt: null },
    ]);
  });

  it('keeps an empty username as null', () => {
    const result = parseBrowserCsv(`${CHROMIUM_HEADER}\n,https://a.com,,pw,\n`);
    expect(result.logins[0]?.username).toBeNull();
  });

  it('keeps usernames and passwords byte for byte', () => {
    const password = ' lead"ing, comma\nnewline ';
    const username = ' "q",\r\nx ';
    const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
    const result = parseBrowserCsv(
      `${CHROMIUM_HEADER}\n,https://a.com,${quote(username)},${quote(password)},\n`,
    );
    expect(result.logins[0]?.username).toBe(username);
    expect(result.logins[0]?.password).toBe(password);
  });

  it('keeps unquoted spaces', () => {
    const result = parseBrowserCsv(`${CHROMIUM_HEADER}\n,https://a.com, u , p ,\n`);
    expect(result.logins[0]).toMatchObject({ username: ' u ', password: ' p ' });
  });
});

describe('parseBrowserCsv: Firefox', () => {
  it('reads the password change time in milliseconds', () => {
    const result = parseBrowserCsv(
      `${FIREFOX_HEADER}\n"https://site.org","ana","pw","","https://site.org","{guid}","1","2","1700000000123"\n`,
    );
    expect(result).toEqual({
      source: 'firefox',
      logins: [
        { origin: 'https://site.org', username: 'ana', password: 'pw', changedAt: 1700000000123 },
      ],
      skipped: [],
    });
  });

  it('detects Firefox by guid alone and gives null for a bad change time', () => {
    const result = parseBrowserCsv(
      'url,username,password,guid,timePasswordChanged\nhttps://a.com,u,p,g,abc\n',
    );
    expect(result.source).toBe('firefox');
    expect(result.logins[0]?.changedAt).toBeNull();
  });

  it('detects Firefox by timePasswordChanged alone', () => {
    const result = parseBrowserCsv(
      'url,username,password,timePasswordChanged\nhttps://a.com,u,p,5\n',
    );
    expect(result.source).toBe('firefox');
    expect(result.logins[0]?.changedAt).toBe(5);
  });
});

describe('parseBrowserCsv: skipped rows', () => {
  it('lists each reason with the 1-based record number counting the header', () => {
    const rows = [
      CHROMIUM_HEADER,
      ',https://ok.com,u,p,',
      ',chrome://settings,u,p,',
      ',https://nopass.com/path?token=1,u,,',
      ',,u,p,',
      ',not a url,u,p,',
      ',https://short.com,u',
      ',ftp://files.example.com/x,u,p,',
    ];
    const result = parseBrowserCsv(`${rows.join('\n')}\n`);
    expect(result.logins).toHaveLength(1);
    expect(result.skipped).toEqual([
      { line: 3, site: 'chrome://settings', reason: 'not-a-website' },
      { line: 4, site: 'https://nopass.com', reason: 'no-password' },
      { line: 5, site: '', reason: 'invalid-url' },
      { line: 6, site: '', reason: 'invalid-url' },
      { line: 7, site: '', reason: 'invalid-row' },
      { line: 8, site: 'ftp://files.example.com', reason: 'not-a-website' },
    ]);
  });

  it('counts a multi-line cell as one record', () => {
    const result = parseBrowserCsv(
      `${CHROMIUM_HEADER}\n,https://a.com,u,"x\ny",\n,chrome://x,u,p,\n`,
    );
    expect(result.skipped).toEqual([{ line: 3, site: 'chrome://x', reason: 'not-a-website' }]);
  });

  it('shows only the package name for android:// sites', () => {
    const result = parseBrowserCsv(
      `${CHROMIUM_HEADER}\n,android://aGFzaC9+/+==@com.example.app/,u,secret,\n`,
    );
    expect(result.skipped).toEqual([
      { line: 2, site: 'android://com.example.app', reason: 'not-a-website' },
    ]);
  });

  it('never puts user info, path, query or password in site', () => {
    const result = parseBrowserCsv(
      `${CHROMIUM_HEADER}\n,https://user:hunter2@host.com/a/b?q=1,u,,\n,chrome://user:hunter2@page/x?y,u,p,\n`,
    );
    expect(result.skipped.map((row) => row.site)).toEqual(['https://host.com', 'chrome://page']);
  });
});

describe('parseBrowserCsv: errors', () => {
  it('rejects an unknown header without quoting the file', () => {
    expect(() => parseBrowserCsv('foo,bar\nsecretcell,other\n')).toThrow(/not a password export/);
    expect(() => parseBrowserCsv('foo,bar\nsecretcell,other\n')).not.toThrow(/secretcell|foo/);
  });

  it('rejects a header missing a required column', () => {
    expect(() => parseBrowserCsv('name,url,username\nx,y,z\n')).toThrow(Error);
  });

  it('rejects empty files', () => {
    expect(() => parseBrowserCsv('')).toThrow(/empty/);
    expect(() => parseBrowserCsv('\uFEFF \n')).toThrow(/empty/);
  });

  it('rejects a file over the byte limit', () => {
    const big = `${CHROMIUM_HEADER}\n,https://a.com,u,${'x'.repeat(MAX_CSV_BYTES)},\n`;
    expect(() => parseBrowserCsv(big)).toThrow(/too large/);
  });

  it('counts bytes, not characters', () => {
    const big = `${CHROMIUM_HEADER}\n,https://a.com,u,${'é'.repeat(MAX_CSV_BYTES / 2)},\n`;
    expect(() => parseBrowserCsv(big)).toThrow(/too large/);
  });

  it('rejects a file over the row limit and accepts exactly the limit', () => {
    const row = ',https://a.com,u,p,\n';
    expect(parseBrowserCsv(`${CHROMIUM_HEADER}\n${row.repeat(MAX_CSV_ROWS)}`).logins).toHaveLength(
      MAX_CSV_ROWS,
    );
    expect(() => parseBrowserCsv(`${CHROMIUM_HEADER}\n${row.repeat(MAX_CSV_ROWS + 1)}`)).toThrow(
      /too many rows/,
    );
  });

  it('rejects an unterminated quote without quoting it', () => {
    expect(() => parseBrowserCsv(`${CHROMIUM_HEADER}\n,https://a.com,u,"oops,\n`)).toThrow(
      /not a valid CSV/,
    );
  });
});
