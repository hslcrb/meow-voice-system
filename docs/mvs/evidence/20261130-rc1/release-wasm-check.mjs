import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {CONTROL_KEYS,writeGestures,GESTURE_RECORD,LAYOUT_VERSION} from './wasm-input/wire.ts';
const assetDir=new URL('./unpack/MVS-combined-web/assets/',import.meta.url);
const files=readdirSync(assetDir).filter(n=>/^chimera-.+\.wasm$/.test(n));
assert.equal(files.length,1);
const wasm=readFileSync(new URL(files[0],assetDir)), mod=new WebAssembly.Module(wasm);
const digest=v=>createHash('sha256').update(v).digest('hex');
assert.deepEqual(WebAssembly.Module.imports(mod),[]);
assert.equal(LAYOUT_VERSION,1);assert.equal(GESTURE_RECORD,272);
const scenes=JSON.parse(readFileSync(new URL('./wasm-input/voice.json',import.meta.url),'utf8'));
const channels=['f0','glide','pressure','breathiness','tension','fry','roughness','vibratoDepth','vibratoRate','drift','voiced','brightness'];
const x=new WebAssembly.Instance(mod,{}).exports;
for(const key of ['engine_new','engine_free','engine_set_body','engine_set_gate','engine_values','engine_set_artic','engine_set_source','engine_records','engine_schedule','engine_release','engine_stop_speech','engine_render']) assert.equal(typeof x[key],'function',key);
function render(s, choose){
 const out=new Float32Array(s.samples), h=x.engine_new(s.fsOut);
 assert.notEqual(h,0);
 try{
  const [female,child]={female:[1,0],child:[0,1]}[s.body]??[0,0];
  if(female||child)x.engine_set_body(h,female,child);
  let i=0,j=0; const ops=[...s.ops].sort((a,b)=>a.at-b.at);
  const values=()=>new Float64Array(x.memory.buffer,x.engine_values(h),32).fill(NaN);
  while(i<out.length){
   while(j<ops.length&&ops[j].at<=i){
    const o=ops[j++];
    switch(o.op){
     case 'gate': x.engine_set_gate(h,o.level);break;
     case 'artic':{const v=values();for(const [k,n] of Object.entries(o.values))v[CONTROL_KEYS.indexOf(k)]=n;x.engine_set_artic(h,o.tipFree===undefined?2:Number(o.tipFree));break;}
     case 'source':{const v=values();for(const [k,n] of Object.entries(o.values))v[channels.indexOf(k)]=Number(n);x.engine_set_source(h);break;}
     case 'schedule': x.engine_schedule(h,writeGestures(x.memory.buffer,x.engine_records(h),o.gestures,4000),o.offset,0);break;
     case 'release': x.engine_release(h,o.tag);break;
     case 'cancel': x.engine_stop_speech(h);break;
     default: throw new Error('Unexpected fixture operation '+o.op);
    }
   }
   const n=Math.min(choose(i),out.length-i,(ops[j]?.at??Infinity)-i);
   assert.ok(n>=1&&n<=4096);
   const p=x.engine_render(h,n);
   out.set(new Float32Array(x.memory.buffer,p,n),i);i+=n;
  }
  return out;
 }finally{x.engine_free(h);}
}
const bytes=f=>Buffer.from(f.buffer,f.byteOffset,f.byteLength);
const data=[];
for(const s of scenes){
 const ref=render(s,()=>128);assert.ok(ref.every(Number.isFinite));assert.ok(ref.some(a=>Math.abs(a)>.001));
 for(const k of [()=>1,()=>7,()=>512,()=>4096,i=>[1,64,127,257,1024][i%5]]){
   const result=render(s,k);
   assert.equal(Buffer.compare(bytes(ref),bytes(result)),0,s.name);
 }
 let peak=0;for(const v of ref)peak=Math.max(peak,Math.abs(v));
 data.push({name:s.name,sampleRate:s.fsOut,frames:s.samples,peak,sha256:digest(bytes(ref))});
}
console.log(JSON.stringify({asset:files[0],sha256:digest(wasm),wasmImports:0,gestureRecordBytes:GESTURE_RECORD,referenceBlock:128,alternatives:[1,7,512,4096,'mixed'],scenarios:data,comparisons:5*data.length,comparedSamples:data.reduce((acc,s)=>acc+s.frames*5,0)},null,2));
