// Actual published CLI and standalone Web module; no browser DOM or external MIDI.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {join,resolve} from 'node:path';
import {mkdtempSync,readFileSync,writeFileSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';

const [cliRoot,webRoot]=process.argv.slice(2).map(s=>resolve(s));
const cli=join(cliRoot,'studio','cli.mjs');
const {parseMidi,scoreFromMidi}=await import(pathToFileURL(join(webRoot,'midi.mjs')));
const {parseMidi:parseCliMidi,scoreFromMidi:cliScore}=await import(pathToFileURL(join(cliRoot,'studio','midi.mjs')));
const cwd=mkdtempSync(join(tmpdir(),'mvs-midi-contract-'));
const B=x=>Buffer.from(x), buf=(...a)=>Buffer.concat(a);
function size(size,n){const x=Buffer.alloc(size);x.writeUIntBE(n,0,size);return x;}
function vlq(n){const a=[n&127];while(n>>=7)a.unshift((n&127)|128);return a;}
const event=(delta,...e)=>B([...vlq(delta),...e]);
const tempo=(delta,us)=>buf(event(delta,255,81,3),size(3,us));
const end=delta=>event(delta,255,47,0);
function file(format,ppq,...tracks){
 return buf(B('MThd'),size(4,6),size(2,format),size(2,tracks.length),size(2,ppq),...tracks.map(t=>buf(B('MTrk'),size(4,t.length),t)));
}
function local(name,data){const p=join(cwd,name);writeFileSync(p,data);return p;}
function run(...a){const r=spawnSync(process.execPath,[cli,...a],{cwd,encoding:'utf8',timeout:10000});assert.ifError(r.error);return r;}
const lyrics=['아','용'];
const notation=local('lyrics.json',JSON.stringify(lyrics));
const total=[];
try{
 for(const ppq of [96,480,960])for(const format of [0,1]){
  // First note crosses 120 BPM -> 60 BPM; second starts later and uses a true note off.
  const notes=format===0?
   buf(tempo(0,500000),event(ppq/2,0x90,60,101),tempo(ppq/2,1000000),event(ppq/2,0x90,60,0),
       event(ppq/2,67,70),event(ppq,0x80,67,64),end(ppq/2)):
   buf(event(ppq/2,0x90,60,101),event(ppq,60,0),event(ppq/2,67,70),event(ppq,0x80,67,64),end(ppq/2));
  const bytes=format===0?file(format,ppq,notes):file(format,ppq,buf(tempo(0,500000),tempo(ppq,1000000),end(0)),notes);
  const f=local('melody.mid',bytes), out=join(cwd,format+'-'+ppq+'.json'), track=format===0?0:1;
  const dir=run('midi-list',f);assert.equal(dir.status,0,dir.stderr);
  assert.deepEqual(JSON.parse(dir.stdout),{format,ppq,tracks:format===0?[{number:0,notes:2}]:[{number:0,notes:0},{number:1,notes:2}]});
  const args=['midi-import',f,'--track',String(track),'--lyrics',notation,'--out',out];
  const res=run(...args);assert.equal(res.status,0,res.stderr);
  const original=readFileSync(out);
  const score=JSON.parse(original);
  assert.deepEqual(parseMidi(bytes),parseCliMidi(bytes));
  assert.deepEqual(score,scoreFromMidi(bytes,track,lyrics));
  assert.deepEqual(score,cliScore(bytes,track,lyrics));
  assert.equal(score.voice,'hybrid');assert.equal(score.sampleRate,44100);
  assert.deepEqual(score.notes.map(n=>[n.midi,n.lyric,n.velocity]),[[60,lyrics[0],101/127],[67,lyrics[1],70/127]]);
  for(const [a,b] of [[score.notes[0].start,.25],[score.notes[0].duration,.75],[score.notes[1].start,1.5],[score.notes[1].duration,1],[score.end,3]])
   assert.ok(Math.abs(a-b)<1e-12,JSON.stringify({a,b,ppq,format}));
  const second=run(...args);assert.equal(second.status,2);assert.match(second.stderr,/EEXIST/);assert.deepEqual(readFileSync(out),original);
  total.push({format,ppq,track,notes:score.notes,end:score.end,existingOutputPreserved:true});
 }
 const P=480;
 const one=buf(event(0,0x90,60,80),event(P,60,0),end(0));
 const source=file(0,P,one);
 const negative=[
  ['tempo outside conductor track',file(1,P,end(0),buf(tempo(0,500000),one)),1,['아'],/템포는 트랙 0/],
  ['missing note off',file(0,P,buf(event(0,0x90,60,80),end(P))),0,['아'],/음표 종료/],
  ['chord is not monophonic',file(0,P,buf(event(0,0x90,60,80),event(0,67,80),event(P,60,0),event(0,67,0),end(0))),0,lyrics,/음을 겹치거나|음표를 겹치거나/],
  ['wrong lyric count',source,0,lyrics,/가사 항목 개수/],
  ['missing track',source,1,['아'],/트랙 번호/]
 ];
 for(const [name,bytes,track,words,error] of negative){
  const f=local('invalid.mid',bytes), w=local('invalid-lyrics.json',JSON.stringify(words)), out=join(cwd,'must-not-exist.json');
  assert.throws(()=>scoreFromMidi(bytes,track,words),error,name);
  assert.throws(()=>cliScore(bytes,track,words),error,name);
  const got=run('midi-import',f,'--track',String(track),'--lyrics',w,'--out',out);
  assert.equal(got.status,2);assert.match(got.stderr,error);assert.ok(!existsSync(out));
 }
 console.log(JSON.stringify({positive:total,negative:negative.map(([name])=>name)},null,2));
}finally{rmSync(cwd,{recursive:true,force:true});}
