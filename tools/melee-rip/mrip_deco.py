# A fighter as stage decoration: its model and jump clips in one .glb (no frame data, no costumes).
#   MC=<code> py mrip_deco.py <out .glb> <mspec id>
#   Dreamland's floating King Dedede (MC=De dedede) and Meta Knight (MC=Mk metaknight) from the mod's PlDe / PlMk.
# mspec 'hide' drops the duplicate / low-poly DObjs the ftData lookup misses in these mod files (Dedede's second body
# set and puffed belly, Meta Knight's second cape).
# Clips: jump (JumpF), flap (the first of the multi-jumps, JumpAerialF2, else JumpAerialF), fall (FallAerial)
import os, sys, runpy
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
out, ID = sys.argv[1], sys.argv[2]
sys.argv = [os.path.join(here, 'mrip.py'), os.path.dirname(out) or '.', ID, 'none']
G = runpy.run_path(sys.argv[0], run_name='mrip')
CLIPS = [('jump', 'JumpF'), ('flap', ['JumpAerialF2', 'JumpAerialF']), ('fall', 'FallAerial')]
# mspec 'two_sided' (true: every DObj, or a list): drawn from both sides (Meta Knight: one eye was missing when culled)
TS = G['SPEC'].get('two_sided', [])
for q in G['prims']:
    if TS is True or q['dobj'] in TS: q['two'] = True
GLB = G['GLB']; _save = GLB.save
def save(self, path):
    for name, src in CLIPS:
        r = G['src_of'](src)
        if r: print(name, G['clip'](self, name, G['figa'](G['AJ'], *r), True), 'frames')
        else: print('  no action for', name)
    _save(self, path)
GLB.save = save
G['model'](out)
