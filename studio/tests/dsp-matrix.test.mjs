import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { encodeWav, renderScore } from '../core.mjs';

const rates = [16000, 44100, 48000, 96000];
const variants = [['human','meow'], ['hybrid','meow'], ['cat','meow'], ['cat','purr'],
  ['cat','hiss'], ['cat','growl'], ['cat','chirp']];
const digest = ({vocal, sampleRate}) => createHash('sha256').update(encodeWav(vocal, sampleRate)).digest('hex');
const stats = (a) => {
  let peak = 0, energy = 0;
  for (const x of a) {
    assert.ok(Number.isFinite(x));
    peak = Math.max(peak, Math.abs(x));
    energy += x * x;
  }
  return {peak, rms: Math.sqrt(energy / a.length)};
};

test('DSP matrix: 7 voices × 4 rates, bounded energy, exact frame counts, and repeatability', () => {
  for (const sampleRate of rates) {
    const hashes = new Set();
    for (const [voice, call] of variants) {
      const raw = {version: 1, voice, call, sampleRate, end: .625,
        notes: [{start:.125, duration:.375, midi:69, lyric:'먀'}]};
      const r = renderScore(raw);
      assert.equal(r.vocal.length, Math.round(sampleRate * .625));
      assert.ok(r.vocal.subarray(0, Math.round(sampleRate * .125)).every(x => x === 0));
      assert.ok(r.vocal.subarray(sampleRate * .5).every(x => x === 0));
      const {peak, rms} = stats(r.vocal);
      assert.ok(peak <= .940001 && rms > .004, `${voice}/${call}/${sampleRate}`);
      const sha256 = digest(r);
      assert.equal(sha256, digest(renderScore(raw)));
      hashes.add(sha256);
    }
    assert.equal(hashes.size, variants.length);
  }
});

test('5-minute offline score and differently sampled backing align at both ends', () => {
  const sampleRate = 16000, backingRate = 8000, samples = new Float32Array(backingRate * 300);
  const marks = [8000, backingRate * 299];
  for (const i of marks) samples[i] = .5;
  const raw = {version: 1, voice:'human', sampleRate, end:300,
    notes: [{start:1, duration:.25, midi:69, lyric:'아'},
      {start:299, duration:.25, midi:69, lyric:'아'}]};
  const r = renderScore(raw, {backing: {sampleRate:backingRate, samples}});
  assert.equal(r.vocal.length, 4_800_000);
  assert.equal(r.mix.length, r.vocal.length);
  assert.equal(r.vocal[sampleRate * 150], 0);
  for (const i of marks.map(x=>x*2)) {
    assert.ok(Math.abs(r.mix[i] - .31) < 1e-6);
    assert.ok(Math.abs(r.mix[i-1] - .155) < 1e-6);
    assert.ok(r.vocal.subarray(i+1, i+250).some(x=>x !== 0));
  }
  assert.equal(r.mix.at(-1), 0);
});
