# Ganondorf's sword smashes from the user's "Sword Ganon" Melee mod (a PlGn.dat / PlGnAJ.dat that put his Smash Ultimate
# sword smashes on his Melee rig): frame data, script events and script sounds of its AttackS4S / AttackHi4 / AttackLw4.
#   MC=Gn MPL=<mod folder>/ py sword_mod.py <framedata_skin13.json from fd_game.py on the mod> <out.json>
# (The animations: mrip.py on the mod, MPL set, then glb_clips.py copies fsmash_m / usmash / dsmash and their _charge
# clips into models/ganondorf-anims.glb as sword_*.) Writes {swordFsmash: {..frame data.., ev, snd}, ...}.
import sys, json, os, re
from mlib import *
import ftcmd
from parts import parts
here = os.path.dirname(os.path.abspath(__file__)); ID = 'ganondorf'; GAME = os.path.abspath(os.path.join(here, '..', '..'))
sys.argv = [sys.argv[0], 'ganondorf'] + sys.argv[1:]
FDJ, OUTP = sys.argv[2:4]
src = open(os.path.join(here, 'mevents.py'), encoding='utf-8').read()
exec(src[src.index('KIND = {'):src.index('path = os.path.join(GAME')])
ss = open(os.path.join(here, 'msnd.py'), encoding='utf-8').read()
exec(ss[ss.index('def script_sounds'):ss.index('# the game\'s move names')])
FDM = json.load(open(FDJ))
out = {}
for gm, fd, act in (('swordFsmash', 'fsmash_m', 'AttackS4S'), ('swordUsmash', 'usmash', 'AttackHi4'), ('swordDsmash', 'dsmash', 'AttackLw4')):
    k = NAME2K[act]; e = dict(FDM[fd]); e['ev'] = events(k, e['totalFrames']); e['snd'] = script_sounds(k)
    out[gm] = e
    print(gm, act, 'events', e['ev'], 'sounds', e['snd'])
json.dump(out, open(OUTP, 'w'), indent=1)
