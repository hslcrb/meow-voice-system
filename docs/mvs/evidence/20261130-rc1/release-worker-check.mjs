import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync,spawnSync} from 'node:child_process';
import {readFileSync,readdirSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {Worker} from 'node:worker_threads';
const source=new URL('./unpack/',import.meta.url);
const work=mkdtempSync(tmpdir()+'/mvs-release-cross-');
const cli=new URL('MVS-studio-cli/studio/cli.mjs',source).pathname;
const {encodeWav,decodeWav}=await import(new URL('MVS-studio-cli/studio/core.mjs',source));
const assetDir=new URL('MVS-combined-web/assets/',source);
const bundle=readdirSync(assetDir).filter(n=>/^render-worker-.+\.js$/.test(n));assert.equal(bundle.length,1);
const target=[new URL('MVS-studio-web/render-worker.mjs',source),new URL(bundle[0],assetDir)];
const workers=target.map(module=>new Worker(new URL('./worker-adapter.mjs',import.meta.url),{workerData:{module:module.href}}));
const render=(w,msg)=>new Promise((resolve,reject)=>{
 const cleanup=()=>{clearTimeout(t);w.off('error',error);w.off('message',data)};
 const error=e=>{cleanup();reject(e)};
 const data=v=>{cleanup();resolve(v)};
 const t=setTimeout(()=>error(new Error('worker timeout')),5000);
 w.once('error',error);w.once('message',data);w.postMessage(msg);
});
const digest=b=>createHash('sha256').update(b).digest('hex');
const run=(op,input,...args)=>execFileSync(process.execPath,[cli,op,input,...args],{cwd:work,env:{PATH:process.env.PATH,LANG:'C.UTF-8'},timeout:5000,stdio:'pipe'});
try{
 const bed=Float32Array.from({length:32000*.625},(_,i)=>i>=8000&&i<14400?.18*Math.sin(2*Math.PI*153*i/32000):0);
 const bedBytes=encodeWav(bed,32000), backing=decodeWav(bedBytes);writeFileSync(work+'/bed.wav',bedBytes);
 let cases=0,results=[];
 for(const sampleRate of [16000,22050,24000,32000,44100,48000,96000])for(const voice of ['cat','human','hybrid'])for(const mix of [false,true]){
  const score={version:1,voice,sampleRate,end:.5,title:'출시 ZIP 비교',notes:[{start:.05,duration:.1,midi:60,lyric:'먀'},{start:.22,duration:.12,midi:64,lyric:'용'.normalize('NFD')}]};
  let id=sampleRate+'-'+voice+'-'+mix;
  let input=work+'/'+id+'.json', wav=work+'/'+id+'.wav', stem=work+'/'+id+'-stem.wav';
  writeFileSync(input,JSON.stringify(score));
  run('render',input,'--out',wav,'--vocal',stem,...(mix?['--backing',work+'/bed.wav']:[]));
  const wavBytes=readFileSync(wav),stemBytes=readFileSync(stem), parsed=decodeWav(wavBytes);
  assert.equal(parsed.sampleRate,sampleRate);assert.equal(parsed.samples.length,Math.round(sampleRate*(mix?.625:.5)));
  const a=await Promise.all(workers.map(w=>render(w,{score,backing:mix?backing:undefined})));
  for(const result of a){
    assert.equal(result.error,undefined);assert.equal(result.sampleRate,sampleRate);
    assert.ok(result.vocal instanceof Float32Array&&result.mix instanceof Float32Array);
    assert.ok(result.mix.every(Number.isFinite));
    assert.equal(Buffer.compare(Buffer.from(encodeWav(result.mix,result.sampleRate)),wavBytes),0);
    assert.equal(Buffer.compare(Buffer.from(encodeWav(result.vocal,result.sampleRate)),stemBytes),0);
  }
  assert.ok(a[0].vocal.slice(Math.round(.06*sampleRate),Math.round(.13*sampleRate)).some(v=>Math.abs(v)>.01));
  assert.ok(a[0].vocal.slice(0,Math.floor(.05*sampleRate)).every(v=>v===0));
  assert.ok(a[0].vocal.slice(Math.ceil(.35*sampleRate)).every(v=>v===0));
  results.push([id,parsed.samples.length,digest(wavBytes)]);cases++;
 }
 let errors=0;
 for(const bad of [{sampleRate:12345},{end:.07},{notes:[]}]){
   const score={version:1,voice:'cat',notes:[{start:0,duration:.25,midi:60,lyric:'먀'}],...bad};
   writeFileSync(work+'/bad.json',JSON.stringify(score));
   const p=spawnSync(process.execPath,[cli,'validate',work+'/bad.json'],{cwd:work,encoding:'utf8',timeout:5000});
   assert.notEqual(p.status,0);assert.equal(p.error,undefined);
   for(const w of workers){const x=await render(w,{score});assert.equal(typeof x.error,'string');assert.ok(p.stderr.includes(x.error));}
   errors++;
 }
 console.log(JSON.stringify({cases,positiveExecutions:3*cases,workerWavAndStemComparisons:4*cases,negativeCases:errors,negativeExecutions:3*errors,casesByRateAndVoice:results},null,2));
} finally {await Promise.all(workers.map(w=>w.terminate()));rmSync(work,{recursive:true,force:true});}
