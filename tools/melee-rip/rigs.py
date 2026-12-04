from parts import parts
import os
for kind, code, id in ((1,'Fx','fox'),(2,'Ca','falcon'),(3,'Dk','dk'),(6,'Lk','pluto'),(13,'Ss','samus'),(17,'Lg','luigi'),(18,'Ms','marth'),(15,'Pr','jigglypuff')):
    os.environ['MC'] = code
    P = parts(kind)
    import importlib, mlib; importlib.reload(mlib)
    kids = lambda j: [k for k in range(mlib.NJ) if mlib.PARENT[k] == j]
    J = lambda n: 'joint_%02d' % P[n]
    torso = P['BustN'] if P['BustN'] != 255 else P['WaistN']
    spine = [P[n] for n in ('WaistN', 'BustN') if P[n] != 255]
    toe = lambda f: kids(P[f])[0] if kids(P[f]) else P[f]
    head = P['HeadN'] if P['HeadN'] != 255 else None
    r = dict(hips='joint_02', spine=['joint_%02d' % s for s in spine], torso='joint_%02d' % torso, head=('joint_%02d' % head) if head is not None else None,
             shL=J('LShoulderJ'), elL=J('LArmJ'), fistL=J('LHandN'), shR=J('RShoulderJ'), elR=J('RArmJ'), fistR=J('RHandN'),
             hipL=J('LLegJ'), knL=J('LKneeJ'), footL=J('LFootJ'), toeL='joint_%02d' % toe('LFootJ'), hipR=J('RLegJ'), knR=J('RKneeJ'), footR=J('RFootJ'), toeR='joint_%02d' % toe('RFootJ'))
    print(id, mlib.NJ, r)
