import json,struct,sys
def load(p):
    b=open(p,'rb').read(); l=struct.unpack_from('<I',b,12)[0]; return json.loads(b[20:20+l]), b
j,b=load(sys.argv[1])
print('nodes',len(j['nodes']),[n.get('name') for n in j['nodes']][:60])
print('skins',[(len(s['joints']),s.get('skeleton')) for s in j.get('skins',[])])
print('meshes',len(j.get('meshes',[])),'mats',len(j.get('materials',[])),'images',len(j.get('images',[])))
for n in j['nodes'][:6]: print(n)
an=j.get('animations',[])
print('anims',len(an),[a.get('name') for a in an][:400])
if an:
  a=an[0]; print('ch0',[ (j['nodes'][c['target']['node']].get('name'),c['target']['path']) for c in a['channels']][:10])
  s=a['samplers'][0]; acc=j['accessors'][s['input']]; print('input acc',acc)
