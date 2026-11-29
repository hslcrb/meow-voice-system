import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

test('standalone release is reproducible, checksummed and contains executable CLI and notices', () => {
  const root = mkdtempSync(join(tmpdir(), 'mvs-release-'));
  try {
    const build = (dir) => {
      const result = spawnSync('python3', ['tools/release/package.py', dir], { encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr);
      return readdirSync(dir).sort();
    };
    const first = join(root, 'a'), second = join(root, 'b');
    const names = build(first);
    assert.deepEqual(names, ['MVS-studio-cli.zip', 'MVS-studio-web.zip', 'SHA256SUMS']);
    assert.deepEqual(build(second), names);
    for (const name of names) assert.deepEqual(readFileSync(join(first, name)), readFileSync(join(second, name)));
    for (const name of names.filter((x) => x.endsWith('.zip'))) {
      const digest = createHash('sha256').update(readFileSync(join(first, name))).digest('hex');
      assert.match(readFileSync(join(first, 'SHA256SUMS'), 'utf8'), new RegExp(digest + '  ' + name.replace('.', '\\.')));
    }
    const inspect = spawnSync('python3', ['-m', 'zipfile', '-e', join(first, 'MVS-studio-cli.zip'), root], { encoding: 'utf8' });
    assert.equal(inspect.status, 0, inspect.stderr);
    assert.match(readFileSync(join(root, 'MVS-studio-cli', 'LICENSE'), 'utf8'), /Jameson Hodge/);
    const cli = spawnSync(process.execPath, [join(root, 'MVS-studio-cli', 'studio', 'cli.mjs'), 'validate',
      join(root, 'MVS-studio-cli', 'studio', 'examples', 'meow.json')], { encoding: 'utf8' });
    assert.equal(cli.status, 0, cli.stderr);
    const refused = spawnSync('python3', ['tools/release/package.py', first], { encoding: 'utf8' });
    assert.notEqual(refused.status, 0);
  } finally { rmSync(root, {recursive:true, force:true}); }
});
