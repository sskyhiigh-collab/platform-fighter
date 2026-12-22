# The game scripts OpenSmash's decompile refused only for a manager-object argument (lib::Singleton<...>::instance_:
# FighterCutInManager's finishing-throw camera zoom, in every throw script): decompiled again with OpenSmash's own
# acmd_decomp.py, the singleton printed as an argument instead of refused. OpenSmash's files are not touched; the
# scripts go to work folder (temp files)/ultimate/<fighter>/data/game_extra.cpp, which u_acmd.py reads after game.cpp.
#   ..\OpenSmash\deps\venv\Scripts\python.exe tools/ultimate-rip/u_acmd_extra.py <fighter>
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
OS = os.path.join(HERE, '..', '..', '..', 'OpenSmash')
TOOLS = os.path.join(OS, 'ssbu-recomp', 'fighter_sdk', 'tools')
sys.path.insert(0, TOOLS)
os.chdir(TOOLS)
import acmd_decomp as A   # noqa: E402

fighter = sys.argv[1]
for cls in [c for c in vars(A).values() if isinstance(c, type) and hasattr(c, 'scalar')]:
    old = cls.scalar
    def scalar(self, v, name, old=old):
        return v if v[0] == 'singleton' else old(self, v, name)
    cls.scalar = scalar
for cls in [c for c in vars(A).values() if isinstance(c, type) and hasattr(c, 'expr')]:
    olde = cls.expr
    def expr(self, v, want=None, olde=olde):
        if v[0] == 'singleton':
            return 'singleton(%s)' % (A.singleton_name(v[1]) if hasattr(A, 'singleton_name') else v[1])
        return olde(self, v, want)
    cls.expr = expr

# The finishing throw's camera offset (FighterCutInManager::set_throw_finish_offset, Mega Man's throws, Incineroar's
# Alolan Whip): a Vector3f passed by value, a type the decompiler refuses; read as a plain register (the call is the
# camera's only: u_acmd.py ignores it), so the rest of the script decompiles
for cls in [c for c in vars(A).values() if isinstance(c, type) and hasattr(c, 'call_import')]:
    oldc = cls.call_import
    def call_import(self, sym, oldc=oldc):
        if 'FighterCutInManager' in sym and 'offset' in sym:   # (skipped: camera only; its result is unused)
            for r in range(0, 18): self.reg['x%d' % r] = A.UNDEF if hasattr(A, 'UNDEF') else self.reg['x%d' % r]
            return
        return oldc(self, sym)
    cls.call_import = call_import
refused = {x['name'] for x in json.load(open(os.path.join(OS, 'ssbu-recomp', 'fighters', 'tools_out', fighter + '_acmd.json')))['scripts']
           if x['kind'] == 'game' and not x['ok'] and ('singleton' in x.get('why', '') or 'FighterCutInManager' in x.get('why', ''))}
mod, res, reasons, out, syms, _b, _ba = A.run_module(fighter, True)
dst = os.path.join(HERE, '..', '..', 'work folder (temp files)', 'ultimate', fighter, 'data')
os.makedirs(dst, exist_ok=True)
text, got = ['// %s: game scripts OpenSmash refused for a singleton argument, decompiled by u_acmd_extra.py' % fighter], []
for sname, thunk, lines in sorted(out.get('game', [])):
    if sname in refused:
        text += ['ACMD(%s, %s) {' % (fighter, sname)] + lines + ['}', '']
        got.append(sname)
open(os.path.join(dst, 'game_extra.cpp'), 'w', newline='\n').write('\n'.join(text))
print('%d of %d refused scripts: %s' % (len(got), len(refused), ', '.join(got)))
print('still refused:', ', '.join(sorted(refused - set(got))) or 'none')
