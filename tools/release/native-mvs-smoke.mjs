import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {decodeWav,encodeWav} from '../../studio/core.mjs';

const native = resolve(process.argv[2] ?? 'target/release/chimera');
const root = mkdtempSync(join(tmpdir(),'mvs-native-test-'));
try {
  const score = join(root,'score.json'), backing = join(root,'mr.wav');
  const input = {version:1, voice:'human', sampleRate:48000, end:1.4, notes:[
    {start:.25, duration:.24, midi:64, lyric:'아'}, {start:.85, duration:.28, midi:67, lyric:'오'}
  ]};
  writeFileSync(score, JSON.stringify(input));
  const mr = new Float32Array(48000 * 1.5);
  for (const n of input.notes) mr[Math.round(n.start * 48000)] = .45;
  writeFileSync(backing, encodeWav(mr,48000));
  const run = (out, ...extras) => {
    const file=join(root,out);
    execFileSync(process.execPath,['studio/cli.mjs','render-native',score,'--native',native,'--out',file,...extras],{stdio:'pipe'});
    return decodeWav(readFileSync(file)).samples;
  };
  const vocal = run('vocal.wav');
  const mix = run('mix.wav','--backing',backing);
  assert.equal(vocal.length,67200);
  assert.equal(mix.length,72000);
  for (const n of input.notes) {
    const start=Math.round(n.start*48000);
    assert.ok(vocal.subarray(start+1000,start+6000).some(x=>Math.abs(x)>.02));
    assert.ok(Math.abs(mix[start] - (.62 * .45 + .81 * vocal[start])) < .00008);
    assert.ok(Math.abs(mix[start+3] - .81 * vocal[start+3]) < .00008);
  }
  assert.equal(mix.at(-1),0);
  console.log('Native MVS PoC: 2 Hangul notes; 67200 vocal / 72000 mix frames; two MR cues at exact 48 kHz sample positions.');
} finally {
  rmSync(root,{recursive:true,force:true});
}
