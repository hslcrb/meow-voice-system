import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {decodeWav,encodeWav} from '../core.mjs';
const invoke=(...args)=>spawnSync(process.execPath,['studio/cli.mjs',...args],{encoding:'utf8'});
test('CLI validates, mixes real WAV backing and emits an independent vocal',()=>{
  const dir=mkdtempSync(join(tmpdir(),'mvs-cli-'));
  try {
    const mr=join(dir,'mr.wav'),out=join(dir,'mix.wav'),stem=join(dir,'vocal.wav');
    writeFileSync(mr,encodeWav(new Float32Array(64000).fill(.1),16000));
    const check=invoke('validate','studio/examples/meow.json');
    assert.equal(check.status,0,check.stderr);
    assert.equal(JSON.parse(check.stdout).notes,5);
    const r=invoke('render','studio/examples/meow.json','--out',out,'--backing',mr,'--vocal',stem);
    assert.equal(r.status,0,r.stderr);
    assert.equal(decodeWav(readFileSync(out)).samples.length,176400);
    assert.equal(decodeWav(readFileSync(stem)).samples[0],0);
    assert.ok(decodeWav(readFileSync(out)).samples[0]>.05);
  } finally{rmSync(dir,{recursive:true,force:true});}
});
test('show is self-contained, reflects escaped lyrics, and embeds playable WAV',()=>{
  const dir=mkdtempSync(join(tmpdir(),'mvs-show-'));
  try {
    const raw=JSON.parse(readFileSync('studio/examples/meow.json'));
    raw.title='<script>alert(9)</script>';
    const inFile=join(dir,'score.json'),out=join(dir,'show.html');
    writeFileSync(inFile,JSON.stringify(raw));
    const r=invoke('show',inFile,'--out',out);
    assert.equal(r.status,0,r.stderr);
    const html=readFileSync(out,'utf8');
    assert.ok(html.includes('&lt;script&gt;alert(9)&lt;/script&gt;'));
    assert.ok(html.includes('data:audio/wav;base64,UklGR'));
    assert.ok(!html.includes('<script>alert(9)'));
  } finally{rmSync(dir,{recursive:true,force:true});}
});
test('CLI refuses unrecognized options and no partial output on validation failure',()=>{
  assert.notEqual(invoke('render','studio/examples/meow.json','--at','3').status,0);
  assert.notEqual(invoke('render','studio/examples/meow.json','--out','/tmp/mvs-invalid.mid').status,0);
});
test('CLI validates and keeps an explicit score end in the audio and stage',()=>{
  const dir=mkdtempSync(join(tmpdir(),'mvs-end-'));
  try {
    const inFile=join(dir,'score.json'),audio=join(dir,'mix.wav'),html=join(dir,'stage.html');
    writeFileSync(inFile,JSON.stringify({version:1,voice:'human',sampleRate:16000,end:.75,
      notes:[{start:.125,duration:.25,midi:69,lyric:'이'}]}));
    const summary=invoke('validate',inFile);
    assert.equal(summary.status,0,summary.stderr);
    assert.equal(JSON.parse(summary.stdout).end,.75);
    const rendered=invoke('render',inFile,'--out',audio);
    assert.equal(rendered.status,0,rendered.stderr);
    const {samples}=decodeWav(readFileSync(audio));
    assert.equal(samples.length,12000);
    assert.ok(samples.subarray(6000).every(sample=>sample===0));
    assert.ok(samples.subarray(2300,5500).some(sample=>Math.abs(sample)>.01));
    const stage=invoke('show',inFile,'--out',html);
    assert.equal(stage.status,0,stage.stderr);
    const page=readFileSync(html,'utf8');
    assert.match(page,/합성 · 0\.75초/);
    assert.match(page,/data-until="0\.375"/);
  } finally{rmSync(dir,{recursive:true,force:true});}
});
test('CLI reports LRC offsets from local score without changing either input',()=>{
  const dir=mkdtempSync(join(tmpdir(),'mvs-lrc-audit-'));
  try {
    const score=join(dir,'score.json'),lrc=join(dir,'lines.lrc');
    const scoreData=JSON.stringify({version:1,voice:'human',notes:[{start:.47,duration:.4,midi:69,lyric:'안녕'}]});
    const lrcData='[00:00.50]비교용';
    writeFileSync(score,scoreData);writeFileSync(lrc,lrcData);
    const result=invoke('lrc-audit',score,'--lyrics',lrc,'--tolerance-ms','25');
    assert.equal(result.status,0,result.stderr);
    assert.deepEqual(JSON.parse(result.stdout),{toleranceMs:25,rows:[
      {start:.5,lyric:'비교용',noteNumber:1,noteStart:.47,deltaMs:-30,withinTolerance:false,soundingNoteNumber:1},
    ]});
    assert.equal(readFileSync(score,'utf8'),scoreData);
    assert.equal(readFileSync(lrc,'utf8'),lrcData);
    assert.notEqual(invoke('lrc-audit',score,'--lyrics',lrc,'--tolerance-ms','abc').status,0);
  } finally {rmSync(dir,{recursive:true,force:true});}
});

test('a rejected second WAV leaves the original file and no partial mix',()=>{
  const dir=mkdtempSync(join(tmpdir(),'mvs-dual-output-'));
  try {
    const mix=join(dir,'new.wav'), stem=join(dir,'original.wav');
    writeFileSync(stem, 'existing');
    const result=invoke('render','studio/examples/meow.json','--out',mix,'--vocal',stem);
    assert.notEqual(result.status,0);
    assert.equal(readFileSync(stem,'utf8'),'existing');
    assert.throws(()=>readFileSync(mix), {code:'ENOENT'});
  } finally{rmSync(dir,{recursive:true,force:true});}
});
