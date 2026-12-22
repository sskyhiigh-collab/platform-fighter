# Calibration: the old Little Mac (a Project+ port, src/characters/littlemac-frames.js: values tuned to play like Melee)
# against the Ultimate import (u_acmd.py's JSON), move by move, to find how Ultimate's numbers map to Melee-like ones.
#   py tools/ultimate-rip/u_compare.py <old frames.js> <new framedata.json> [report.txt]
# Per move: its strongest hitbox (most damage) on each side, and the first active frame. Per field: the ratio new / old
# over all paired moves, with its median and spread. A steady ratio (small spread) is a conversion factor; a ratio
# that varies move to move was tuned by hand in P+ and stays raw (the user decides).
import json, statistics, sys

old_path, new_path = sys.argv[1], sys.argv[2]
t = open(old_path, encoding='utf-8').read()
OLD = json.loads(t[t.index('= {') + 2:t.rindex('}') + 1])
NEW = json.load(open(new_path))

def strongest(e):
    if not e: return None
    best = None
    for w in e.get('hitFrames') or []:
        for h in w['hitboxes']:
            if h.get('element') in ('grab', 'empty'): continue
            if not best or h['damage'] > best[1]['damage']: best = (w, h)
    return best
def first(e):
    ws = [w for w in (e or {}).get('hitFrames') or [] if any(h.get('element') not in ('grab', 'empty') for h in w['hitboxes'])]
    return ws[0]['start'] if ws else None

FIELDS = ('damage', 'baseKb', 'kbGrowth', 'weightDepKb', 'angle')
rows, ratios = [], {f: [] for f in FIELDS + ('start',)}
for name in sorted(set(OLD) & set(NEW)):
    a, b = strongest(OLD[name]), strongest(NEW[name])
    if not a or not b: continue
    ho, hn = a[1], b[1]
    r = dict(name=name, start=(first(OLD[name]), first(NEW[name])))
    for f in FIELDS:
        r[f] = (ho.get(f), hn.get(f))
        if f != 'angle' and ho.get(f) and hn.get(f) is not None: ratios[f].append((hn[f] / ho[f], name))
    if r['start'][0] and r['start'][1]: ratios['start'].append((r['start'][1] / r['start'][0], name))
    rows.append(r)

out = []
P = out.append
P('%-18s %-9s %-11s %-11s %-11s %-11s %s' % ('move', 'start', 'damage', 'base kb', 'kb growth', 'set kb', 'angle'))
for r in rows:
    P('%-18s %-9s %-11s %-11s %-11s %-11s %s' % (r['name'], '%s/%s' % r['start'], *('%g/%g' % tuple(x if x is not None else -1 for x in r[f]) for f in FIELDS)))
P('')
P('ratio new / old per field (median, middle half, all), over the moves both have:')
for f, v in ratios.items():
    if not v: continue
    xs = sorted(x for x, _ in v); q = lambda p: xs[min(len(xs) - 1, int(p * len(xs)))]
    P('  %-11s n=%-3d median %.2f  middle half %.2f-%.2f  all %.2f-%.2f' % (f, len(xs), statistics.median(xs), q(0.25), q(0.75), xs[0], xs[-1]))
    lo, hi = q(0.25), q(0.75)
    odd = [n for x, n in v if x < lo / 1.5 or x > hi * 1.5]
    if odd: P('              far from the rest: ' + ', '.join(odd))
angles_same = sum(1 for r in rows if r['angle'][0] == r['angle'][1])
P('angles equal on %d of %d moves' % (angles_same, len(rows)))
text = '\n'.join(out)
print(text)
if len(sys.argv) > 3: open(sys.argv[3], 'w', encoding='utf-8').write(text + '\n')
