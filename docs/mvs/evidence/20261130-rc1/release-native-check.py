"""Compare released Studio's native adapter against the actual released Chimera CLI.
Usage: python3 release-native-check.py STUDIO_PACKAGE_ROOT CHIMERA_BINARY
Only generates self-authored scores/backing under a temporary directory. Prints JSON.
"""
import copy
import hashlib
import json
import math
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import wave

RATE = 48000
F32 = struct.Struct('<f')
def float32(x):
    return F32.unpack(F32.pack(x))[0]
def pcm(path):
    with wave.open(str(path), 'rb') as w:
        channels, width, rate, count, _, _ = w.getparams()
        assert channels in (1, 2) and width == 2
        raw = w.readframes(count)
    return rate, channels, struct.unpack(f'<{count * channels}h', raw)
def as_audio(interleaved, channels):
    if channels == 1:
        return [x / 32768 for x in interleaved]
    return [(a+b)/65536 for a, b in zip(interleaved[::2], interleaved[1::2])]
def quantize(value):
    return math.floor(value * (32768 if value < 0 else 32767) + .5)

def main():
    root, binary = map(lambda s: Path(s).resolve(strict=True), sys.argv[1:])
    cli = root / 'studio/cli.mjs'
    cases = []
    with tempfile.TemporaryDirectory(prefix='mvs-native-matrix-') as tmp:
        cwd = Path(tmp)
        env = os.environ.copy()
        env['TMPDIR'] = tmp
        def run(args):
            return subprocess.run(args, cwd=cwd, env=env, capture_output=True,
                                  text=True, timeout=60)
        def write_json(name, obj):
            (cwd / name).write_text(json.dumps(obj, ensure_ascii=False), encoding='utf8')
        def render(score, out, *extra, executable=binary):
            write_json('score.json', score)
            return run(['node', str(cli), 'render-native', 'score.json', '--native',
                        str(executable), '--out', out, *extra])
        for name, t0, dur1, rest, dur2, end, lyrics, normalized in [
            ('late-cue-explicit-tail', .25, .25, .375, .25, 1.375, ('아','오'), '아 오'),
            ('zero-cue-adjacent', 0., .25, 0., .375, None, ('나','유'), '나 유'),
            ('decomposed-hangul', .125, .25, .25, .25, 1.1, ('먀','용'), '먀 용')
        ]:
            score = {'version':1,'sampleRate':RATE,'voice':'human','notes':[
                {'start':t0,'duration':dur1,'midi':64,'lyric':lyrics[0]},
                {'start':t0+dur1+rest,'duration':dur2,'midi':67,'lyric':lyrics[1]}]}
            if end is not None:
                score['end'] = end
            # Independent explicit fixture: do not import the Studio adapter.
            melody = {'bpm':60,'t0':t0,'lyrics':normalized,'vibrato':0,
                      'notes':[[64,dur1]]+([[0,rest]] if rest else [])+[[67,dur2]]}
            write_json('melody.json', melody)
            raw_path = cwd / f'{name}.wav'
            direct = run([str(binary),'render','notes','melody.json',str(raw_path)])
            assert direct.returncode == 0, direct.stderr
            rate, ch, raw = pcm(raw_path)
            assert rate == RATE
            frames = round((end if end is not None else t0+dur1+rest+dur2) * RATE)
            vocal = (as_audio(raw, ch) + [0.] * frames)[:frames]
            assert max(map(abs, vocal)) > .01
            first = next(i for i,v in enumerate(vocal) if v)
            for brate, bchannels, blen in [(0,0,0),(22050,1,.5),(32000,2,.91),(96000,2,1.6)]:
                backing = []
                extra = []
                if brate:
                    count = math.floor(brate*blen)
                    ints = [((i*157 + (997 if chn else 0)) % 8001) - 4000
                            for i in range(count) for chn in range(bchannels)]
                    with wave.open(str(cwd/'backing.wav'), 'wb') as w:
                        w.setparams((bchannels,2,brate,0,'NONE',''))
                        w.writeframes(struct.pack(f'<{len(ints)}h', *ints))
                    backing = as_audio(ints,bchannels)
                    extra = ['--backing','backing.wav']
                out = f'{name}-{brate}.wav'
                result = render(score,out,*extra)
                assert result.returncode == 0, result.stderr
                actual_rate, actual_ch, output = pcm(cwd/out)
                expected_frames = max(frames, math.floor(len(backing)*RATE/brate+.5) if brate else 0)
                assert (actual_rate,actual_ch,len(output)) == (RATE,1,expected_frames)
                expected = []
                for i in range(expected_frames):
                    v = vocal[i] if i < frames else 0.
                    if brate:
                        pos = i * (brate/RATE)
                        q = math.floor(pos)
                        x = backing[q] if q < len(backing) else 0.
                        y = backing[q+1] if q+1 < len(backing) else x
                        v = float32(max(-.99,min(.99,v*.81 + (x+(y-x)*(pos-q))*.62)))
                    expected.append(quantize(v))
                diffs = sum(a != b for a,b in zip(output,expected))
                assert diffs == 0, (name,brate,diffs)
                cases.append({'score':name,'backingHz':brate,'backingChannels':bchannels,
                              'samples':expected_frames,'differentSamples':diffs, 'scoreCueFrame':round(t0*RATE), 'firstDryNonZeroFrame':first,
                              'preCueNonZeroSamples':sum(v != 0 for v in vocal[:round(t0*RATE)]),
                              'preCuePeakPcm16':max((abs(quantize(v)) for v in vocal[:round(t0*RATE)]), default=0),
                              'sha256':hashlib.sha256((cwd/out).read_bytes()).hexdigest()})
        negatives=[]
        for key,value in [('sampleRate',44100),('voice','cat'),('voice','hybrid'),
                          ('articulation','nasal'),('end',299.1),('lyric','오아'),
                          ('lyric','a'),('midi',0),('velocity',.6)]:
            bad = copy.deepcopy(score)
            if key in ('lyric','midi','velocity'):
                bad['notes'][0][key] = value
            else:
                bad[key] = value
            result = render(bad,'forbidden.wav')
            assert result.returncode == 2 and '최대 299초' in result.stderr, result.stderr
            assert not (cwd/'forbidden.wav').exists()
            negatives.append({'case':f'{key}={value}','exit':2,'newOutput':False})
        for name,test,diagnostic,out in [
            ('missing binary',lambda:render(score,'forbidden.wav',executable='./missing-chimera'),'ENOENT','forbidden.wav'),
            ('pre-existing output',lambda:render(score,'reserved.wav'),'EEXIST','reserved.wav'),
            ('native stem option',lambda:render(score,'forbidden.wav','--vocal','stem.wav'),'--vocal','forbidden.wav')
        ]:
            reserved = cwd/'reserved.wav'
            reserved.write_bytes(b'keep existing file')
            result = test()
            assert result.returncode == 2 and diagnostic in result.stderr, result.stderr
            assert (cwd/out).exists() == (out == 'reserved.wav')
            assert reserved.read_bytes() == b'keep existing file' and not (cwd/'stem.wav').exists()
            negatives.append({'case':name,'exit':2,'newOutput':False})
        assert not list(cwd.glob('mvs-chimera-*')), 'temporary native work not cleaned'
    print(json.dumps({'positive':cases,'negative':negatives,
                      'samplesCompared':sum(c['samples'] for c in cases),
                      'temporaryNativeDirsRemaining':0}, ensure_ascii=False,indent=2))

if __name__ == '__main__':
    main()
