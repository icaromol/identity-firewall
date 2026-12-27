// Builds the add-on from the extracted sources zip and compares it with the
// repository build. Run `pnpm zip:firefox` first.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { inflateRawSync } from 'node:zlib';

const output = resolve('.output');
const buildDir = 'firefox-mv2';

export function unzip(zipPath, destination) {
  const zip = readFileSync(zipPath);
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0) throw new Error(`${zipPath} is not a zip file`);
  const count = zip.readUInt16LE(end + 10);
  let entry = zip.readUInt32LE(end + 16);
  for (let i = 0; i < count; i++) {
    const method = zip.readUInt16LE(entry + 10);
    const size = zip.readUInt32LE(entry + 20);
    const nameLength = zip.readUInt16LE(entry + 28);
    const extraLength = zip.readUInt16LE(entry + 30);
    const commentLength = zip.readUInt16LE(entry + 32);
    const local = zip.readUInt32LE(entry + 42);
    const name = zip.toString('utf8', entry + 46, entry + 46 + nameLength);
    entry += 46 + nameLength + extraLength + commentLength;
    if (name.endsWith('/')) continue;
    const target = resolve(destination, name);
    if (relative(destination, target).startsWith('..'))
      throw new Error(`Unsafe path in zip: ${name}`);
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const data = zip.subarray(start, start + size);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, method === 8 ? inflateRawSync(data) : data);
  }
}

function listFiles(root, dir = root) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((item) => {
    const path = join(dir, item.name);
    return item.isDirectory() ? listFiles(root, path) : [relative(root, path)];
  });
}

function run(command, args, cwd) {
  execFileSync(command, args, { cwd, stdio: 'inherit' });
}

function main() {
  const zips = readdirSync(output).filter((name) => name.endsWith('-sources.zip'));
  if (zips.length !== 1) {
    throw new Error(
      `Expected one sources zip in .output, found ${zips.length}. Run pnpm zip:firefox first.`,
    );
  }

  const temp = mkdtempSync(join(tmpdir(), 'sources-build-'));
  try {
    unzip(join(output, zips[0]), temp);
    run('pnpm', ['install', '--frozen-lockfile'], temp);
    run('pnpm', ['build:firefox'], temp);

    const expected = join(output, buildDir);
    const actual = join(temp, '.output', buildDir);
    const expectedFiles = listFiles(expected).sort();
    const actualFiles = listFiles(actual).sort();
    const differences = [
      ...expectedFiles
        .filter((file) => !actualFiles.includes(file))
        .map((file) => `missing: ${file}`),
      ...actualFiles
        .filter((file) => !expectedFiles.includes(file))
        .map((file) => `extra: ${file}`),
      ...expectedFiles
        .filter((file) => actualFiles.includes(file))
        .filter(
          (file) => !readFileSync(join(expected, file)).equals(readFileSync(join(actual, file))),
        )
        .map((file) => `different: ${file}`),
    ];
    if (differences.length > 0) {
      throw new Error(`The sources zip does not reproduce the add-on:\n${differences.join('\n')}`);
    }
    console.log(`The sources zip reproduces all ${expectedFiles.length} files of the add-on.`);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
