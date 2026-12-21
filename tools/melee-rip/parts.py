import sys, struct
sys.path.insert(0, r'C:/Users/shaya/Documents/little mac wip/tools')
from hsd import Archive
F = r'C:/Users/shaya/Documents/Games/melee/melee ace filesystem/files/'
CO = Archive(open(F + 'PlCo.dat', 'rb').read()); r = CO.root['ftLoadCommonData']
NAMES = 'TopN TransN XRotN YRotN HipN WaistN LLegJA LLegJ LKneeJ LFootJA LFootJ RLegJA RLegJ RKneeJ RFootJA RFootJ BustN LShoulderN LShoulderJA LShoulderJ LArmJ LHandN L1stNa L1stNb L2ndNa L2ndNb L3rdNa L3rdNb L4thNa L4thNb LThumbNa LThumbNb LHandNb NeckN HeadN RShoulderN RShoulderJA RShoulderJ RArmJ RHandN R1stNa R1stNb R2ndNa R2ndNb R3rdNa R3rdNb R4thNa R4thNb RThumbNa RThumbNb RHandNb ThrowN TransN2'.split()
pt = CO.ptr(r + 0x10)
def parts(kind):
    t = CO.ptr(pt + 4 * kind); p2j = CO.ptr(t + 4); n = struct.unpack_from('>I', CO.data, t + 8)[0]
    return {NAMES[i] if i < len(NAMES) else 'P%d' % i: CO.data[p2j + i] for i in range(min(n, len(NAMES)))}
if __name__ == '__main__':
    for k, nm in ((1, 'fox'), (2, 'falcon'), (3, 'dk'), (6, 'link'), (13, 'samus'), (15, 'puff'), (17, 'luigi'), (18, 'marth')):
        P = parts(k); print(nm, {x: P[x] for x in ('HipN','WaistN','BustN','HeadN','LShoulderJ','LArmJ','LHandN','RShoulderJ','RArmJ','RHandN','LLegJ','LKneeJ','LFootJ','RLegJ','RKneeJ','RFootJ','ThrowN') if x in P})
# m-ex custom fighters (the user's REX ports: Snake, Little Mac, Ike) have no PlCo row: their common-bone table is the
# fighter json's boneDefinitions.lookup (same order as PlCo's table, after trimmedSize / boneCount)
MEX = {'Snk': '065', 'Lm': '062', 'Ik': '068'}
def mex_parts(code):
    import json as _j
    d = _j.load(open(F.replace('/files/', '/data/fighters/') + MEX[code] + '.json'))['boneDefinitions']['lookup']
    return {k: v for k, v in list(d.items())[2:]}
_parts0 = parts
def parts(kind):
    return mex_parts(kind) if isinstance(kind, str) else _parts0(kind)
