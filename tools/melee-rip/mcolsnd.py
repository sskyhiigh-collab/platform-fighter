# The sounds the colour animations play (colanims.json op 22, ftAction_80071B50: Sound Effect), rendered once from the
# common sound set: py mcolsnd.py -> sounds/melee-common/<sfx id>.wav (msnd.py's stream / bank decoding)
import os, sys, json
sys.argv = ['msnd.py', 'falcon']; os.environ.setdefault('MC', 'Ca')
_s = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'msnd.py'), encoding='utf-8').read()
exec(_s[:_s.index('def arr(p):')])
d = json.load(open(os.path.join(GAME, 'models', 'effects', 'colanims.json')))
ids = sorted({o[2] for o in d['ops'] if o[0] == 22})
out = os.path.join(GAME, 'sounds', 'melee-common'); os.makedirs(out, exist_ok=True)
for sid in ids: print(sid, 'ok' if render(sid, os.path.join(out, '%d.wav' % sid)) else 'missing')
