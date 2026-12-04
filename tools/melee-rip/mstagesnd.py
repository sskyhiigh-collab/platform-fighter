# Rip stage sounds by Melee sound id (stages' banks, e.g. pupupu.ssm for Dreamland 64), with msnd.py's decoder:
#   py mstagesnd.py <out folder> <sound id ...>   (ids decimal or 0x hex)  -> <out>/<id>.wav
# Dreamland's Whispy blowing (decomp gr/groldpupupu.c): 0x72BF0 (blowing one way), 0x72BF1 (the other).
import os, sys
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
src = open(os.path.join(here, 'msnd.py'), encoding='utf-8').read()
src = src[:src.index('# --- ftData +0x4C')].replace("ID = sys.argv[1];", "ID = 'stage';").replace("[CODE]", ".get(CODE)")
exec(compile(src, 'msnd.py', 'exec'))
out = sys.argv[1]
for a in sys.argv[2:]:
    sid = int(a, 0); p = os.path.join(out, '%d.wav' % sid)
    print(hex(sid), stream(sid), 'wrote ' + p if render(sid, p) else 'no sample')
