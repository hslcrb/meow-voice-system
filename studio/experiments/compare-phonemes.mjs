// Compare rendered PCM, not whether a listener can identify the lyric.
// Usage: node studio/experiments/compare-phonemes.mjs [path/to/chimera] > contrasts.json
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { decodeWav, encodeWav, renderScore } from '../core.mjs';

const args = process.argv.slice(2);
if (args.length > 1 || args[0] === '--help') {
  console.log('node studio/experiments/compare-phonemes.mjs [path/to/chimera]');
  process.exit(args.length > 1 ? 2 : 0);
}
const native = args.length ? resolve(args[0]) : null;
const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
const temporary = native ? mkdtempSync(join(tmpdir(), 'mvs-contrast-')) : null;
const pairs = [['밤', '밥'], ['난', '날'], ['밤', '반']];
const modes = [
  { mode: 'JS human', voice: 'human' },
  { mode: 'JS hybrid', voice: 'hybrid' },
  { mode: 'JS cat', voice: 'cat' },
  { mode: 'JS human nasal', voice: 'human', articulation: 'nasal' },
  { mode: 'JS hybrid nasal', voice: 'hybrid', articulation: 'nasal' },
];
if (native) modes.push({ mode: 'Rust human', voice: 'human', native });
const sampleRate = 48000, start = .125, duration = .5, end = .875, midi = 69;
const before = Math.round(start * sampleRate);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const toMs = frame => frame < 0 ? null : frame / sampleRate * 1000;

function measureLead(samples) {
  const first = samples.findIndex(x => x !== 0);
  let peak = 0;
  for (let i = 0; i < before; i++) peak = Math.max(peak, Math.abs(samples[i]));
  return { firstNonzeroMs: toMs(first), preScorePeak: peak };
}

function render({ voice, articulation, native: path }, lyric) {
  const score = {
    version: 1, voice, call: 'meow', sampleRate, end,
    notes: [{ start, duration, midi, lyric }], ...(articulation ? { articulation } : {}),
  };
  let wav;
  if (path) {
    const name = lyric.codePointAt(0).toString(16);
    const scorePath = join(temporary, name + '.json'), wavPath = join(temporary, name + '.wav');
    writeFileSync(scorePath, JSON.stringify(score), { flag: 'wx' });
    const result = spawnSync(process.execPath, [cli, 'render-native', scorePath, '--native', path, '--out', wavPath], {
      encoding: 'utf8', timeout: 30_000, windowsHide: true,
    });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(result.stderr || `native CLI exited ${result.status}`);
    wav = readFileSync(wavPath);
  } else {
    wav = Buffer.from(encodeWav(renderScore(score).vocal, sampleRate));
  }
  const decoded = decodeWav(wav);
  if (decoded.sampleRate !== sampleRate || decoded.samples.length !== Math.round(end * sampleRate)) {
    throw new Error('Unexpected rate or frame count');
  }
  return { wav, samples: decoded.samples };
}

const contrasts = [];
try {
  for (const config of modes) {
    const clips = new Map([...new Set(pairs.flat())].map(lyric => [lyric, render(config, lyric)]));
    for (const [a, b] of pairs) {
      const l = clips.get(a), r = clips.get(b);
      let first = -1, last = -1, count = 0, energy = 0;
      for (let i = 0; i < l.samples.length; i++) {
        const difference = l.samples[i] - r.samples[i];
        if (difference === 0) continue;
        if (first < 0) first = i;
        last = i;
        count++;
        energy += difference * difference;
      }
      contrasts.push({
        mode: config.mode, pair: [a, b], identicalWav: l.wav.equals(r.wav),
        firstDifferenceMs: toMs(first), lastDifferenceMs: toMs(last), differentFrames: count,
        differenceRms: Math.sqrt(energy / l.samples.length),
        left: { ...measureLead(l.samples), sha256: digest(l.wav) },
        right: { ...measureLead(r.samples), sha256: digest(r.wav) },
      });
    }
  }
} finally {
  if (temporary) rmSync(temporary, { recursive: true, force: true });
}
console.log(JSON.stringify({ input: { sampleRate, frames: Math.round(end * sampleRate), start, duration, end, midi }, contrasts }, null, 2));
