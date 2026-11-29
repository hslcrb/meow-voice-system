// Browser-only MusicXML subset. Keep parity with studio/musicxml.py; never add XML to the page.
import {validateScore} from './core.mjs';

const named=(el,name)=>[...(el?.children??[])].filter(child=>child.tagName===name);
const one=(el,name)=>named(el,name)[0];
const text=(el,name,fallback)=>one(el,name)?.textContent??fallback;
const within=(x,lo,hi)=>x >= lo && x <= hi;
const fail=message=>{ throw Error(message); };
const steps=new Map(Object.entries({C:0,D:2,E:4,F:5,G:7,A:9,B:11}));
const forbiddenDirection=new Set(['octave-shift','segno','coda','harp-pedals']);
const allowedSound=new Set(['tempo','dynamics','id','pan','elevation']);

function numeric(raw,label,lo,hi,integer=false) {
  const n=Number(raw);
  if (!/^[+-]?(?:[0-9]{1,9}(?:\.[0-9]{0,9})?|\.[0-9]{1,9})$/.test(raw??'') ||
      !within(n,lo,hi) || (integer && !Number.isInteger(n))) fail(`${label}에 ${lo}~${hi} 범위의 숫자를 적어 주세요.`);
  return n;
}
function pitch(note) {
  const p=one(note,'pitch'), step=steps.get(text(p,'step'));
  if (step===undefined) fail('음표에 C~B의 표준 음높이가 필요합니다.');
  const midi=(numeric(text(p,'octave'),'옥타브',0,9,true)+1)*12+step+
    numeric(text(p,'alter','0'),'정수 음정 변화',-12,12,true);
  if (!within(midi,0,127)) fail('MIDI 0~127 범위의 음높이만 지원합니다.');
  return midi;
}
function newTempo(node,current) {
  const sound=node.tagName==='sound'?node:one(node,'sound');
  if (node.tagName==='direction') {
    if ([...node.querySelectorAll('direction-type > *')].some(child=>forbiddenDirection.has(child.tagName))) {
      fail('옥타브 이동이나 재생 순서 표시는 지원하지 않습니다.');
    }
    if (node.querySelector('metronome') && !sound?.hasAttribute('tempo')) fail('메트로놈에 sound tempo가 필요합니다.');
  }
  if (!sound) return current;
  if (sound.children.length || named(node,'sound').length>1 || one(node,'offset') ||
      [...sound.attributes].some(a=>!allowedSound.has(a.name))) fail('오프셋·재생 순서·스윙 없는 sound tempo만 지원합니다.');
  const raw=sound.getAttribute('tempo');
  return raw===null?current:numeric(raw,'4분음표 템포',.001,9999);
}
function lyric(note,verse) {
  const entries=named(note,'lyric').filter(el=>!verse || (el.getAttribute('number')??'1')===verse);
  if (entries.length>1) fail('가사 절이 여러 개입니다. 절 번호를 지정하세요.');
  const entry=entries[0];
  if (!entry) return null;
  const words=named(entry,'text');
  if (words.length!==1 || words[0].children.length ||
      [...entry.children].some(el=>!['text','syllabic'].includes(el.tagName))) fail('연음·멜리스마 없이 음표당 단일 가사만 지원합니다.');
  const result=words[0].textContent.trim();
  if (!result || [...result].length>32) fail('가사는 음표당 1~32자로 넣어 주세요.');
  return result;
}

export function parseMusicXml(source, {voice='hybrid',verse=''}={}) {
  if (source.startsWith('PK')) fail('압축 MXL 대신 MusicXML 파일을 저장해 주세요.');
  if (source.includes('\0')) fail('UTF-8 MusicXML만 지원합니다.');
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) fail('DOCTYPE과 ENTITY가 없는 MusicXML만 읽습니다.');
  const doc=new DOMParser().parseFromString(source,'application/xml'), root=doc.documentElement;
  if (doc.querySelector('parsererror')) fail('MusicXML 문법을 확인해 주세요.');
  const parts=named(root,'part');
  if (root.tagName!=='score-partwise' || root.namespaceURI || parts.length!==1) fail('score-partwise 형식의 가창 파트 하나만 지원합니다.');
  const title=text(root,'movement-title') || text(one(root,'work'),'work-title') || 'MusicXML 가창';
  const allVerses=new Set([...parts[0].querySelectorAll('lyric')].map(el=>el.getAttribute('number')??'1'));
  if (!verse && allVerses.size>1) fail('가사 절이 여러 개입니다. 절 번호를 지정하세요.');

  const notes=[], voices=new Set(), staffs=new Set();
  let elapsed=0, divisions, tempo, tieStart, trailingRest=false;
  for (const measure of named(parts[0],'measure')) {
    for (const node of measure.children) {
      switch (node.tagName) {
      case 'attributes': {
        if (one(node,'transpose') || one(node,'for-part')) fail('이조가 없는 실제 음높이 악보만 지원합니다.');
        const raw=text(node,'divisions');
        if (raw!==undefined) divisions=numeric(raw,'4분음표 divisions',.001,999999);
        break;
      }
      case 'direction': case 'sound':
        tempo=newTempo(node,tempo);
        break;
      case 'backup': case 'forward':
        fail('다성 및 backup·forward는 지원하지 않습니다.');
        break;
      case 'barline':
        if (one(node,'repeat') || one(node,'ending')) fail('반복과 1·2번 괄호를 펼쳐 단선율로 저장하세요.');
        break;
      case 'note': {
        voices.add(text(node,'voice','1'));
        staffs.add(text(node,'staff','1'));
        if (voices.size>1 || staffs.size>1 || node.querySelector('chord, grace, cue, unpitched')) fail('한 성부의 표준 음정·쉼표만 지원합니다.');
        if (['attack','release','time-only'].some(a=>node.hasAttribute(a)) ||
            node.querySelector('ornaments, glissando, slide, bend, fermata')) fail('음정이나 재생 시각을 바꾸는 기호를 먼저 펼쳐 주세요.');
        if (!divisions || !tempo) fail('첫 음표 전에 divisions와 sound tempo가 필요합니다.');
        let start=elapsed;
        elapsed+=numeric(text(node,'duration'),'음표 duration',.000001,999999)/divisions*60/tempo;
        if (elapsed>300+1e-9) fail('악보는 최대 5분입니다.');
        trailingRest=Boolean(one(node,'rest'));
        const ties=named(node,'tie'), edges=new Set(ties.map(t=>t.getAttribute('type')));
        if (edges.size!==ties.length || ties.some(t=>t.attributes.length!==1) ||
            [...edges].some(edge=>edge!=='start'&&edge!=='stop') || (node.querySelector('tied')&&!edges.size)) fail('붙임줄의 tie 시작·끝을 확인해 주세요.');
        let words=lyric(node,verse);
        if (trailingRest) {
          if (tieStart || edges.size || words!==null) fail('쉼표에 가사나 붙임줄을 쓸 수 없습니다.');
          break;
        }
        const midi=pitch(node);
        if (edges.has('stop')) {
          if (!tieStart || tieStart.midi!==midi || (words!==null && words!==tieStart.lyric)) fail('붙임줄의 음정 또는 가사가 다릅니다.');
          start=tieStart.start;
          words=tieStart.lyric;
        } else if (tieStart || words===null) fail('붙임줄이 닫히지 않았거나 음표에 해당 절의 가사가 없습니다.');
        if (edges.has('start')) {
          tieStart={start,midi,lyric:words};
        } else {
          tieStart=undefined;
          notes.push({start,duration:elapsed-start,midi,lyric:words});
          if (notes.length>5000) fail('최대 5,000개 음표까지 지원합니다.');
        }
        break;
      }
      }
    }
  }
  if (tieStart || !notes.length) fail('음표가 없거나 마지막 붙임줄이 닫히지 않았습니다.');
  return validateScore({version:1,title,voice,notes,...(trailingRest?{end:elapsed}:{})});
}
