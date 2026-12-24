from cfg import S
import json,collections
d=json.load(open(S+'dl/a25.vpc'))['features']
i={}
for f in d:
    b=f['properties']['proj:bbox']; i[(round(b[0]),round(b[1]))]=(f['assets']['data']['href'].split('/')[-1],f['properties']['pc:count'],b)
for k in [(230000,1746250),(230000,1747500),(231250,1746250)]: print(k,i.get(k))
near=[(k,v[0]) for k,v in i.items() if abs(k[0]-230953)<1500 and abs(k[1]-1747497)<1500]; print(near)
json.dump({f'{k[0]}_{k[1]}':v[:2] for k,v in i.items()},open(S+'out/lidx.json','w'))
