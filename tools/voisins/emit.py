# Overture Maps (tiré d'OpenStreetMap) -> cases de décor public/zones/<zone>/<ligne>_<colonne>.json, au même format que public/real.
# Seulement le côté allemand de la frontière : de l'autre côté, l'appli demande les données à l'IGN.
import warnings;warnings.filterwarnings('ignore',category=DeprecationWarning)
import pickle,re,json,math,os,sys,glob
from multiprocessing import Pool
from shapely import wkb,STRtree,make_valid,prepare
from shapely.geometry import box
from shapely.ops import transform
sys.argv=['']
from idx import B
ZONE,COUNTRY='sarre','DE'
LA,LO=.02,.03 # taille d'une case (degrés)
OUT=f'../../public/zones/{ZONE}/'
src=re.sub(r'(?m)^(D=|L=|RAW=|TREE=).*','',open('../vraies-rues/emit.py').read().split('def go(')[0])
exec(src) # tables W, LU, LA (surfaces), kind() et cat() partagées avec emit.py
NATURE=LA;LA=.02
def load(t):return [(r,wkb.loads(r.pop('geometry'))) for r in pickle.load(open(t+'.pkl','rb'))]
RAW={t:load(t) for t in('building','segment','infrastructure','land_use','land','water','place','division')}
LAND=next(wkb.loads(r['geometry']) for r in pickle.load(open('division_area.pkl','rb')) if r['subtype']=='country' and r['country']==COUNTRY and r['class']=='land').intersection(box(B[0]-.02,B[1]-.02,B[2]+.02,B[3]+.02))
TREE={t:STRtree([g for _,g in v]) for t,v in RAW.items()}
prepare(LAND)
KIND_DE=[(r'(?i)\brathaus\b','mairie'),(r'(?i)apotheke','pharmacie'),(r'(?i)b(ä|ae)cker|backhaus|konditorei','boulangerie'),(r'(?i)bahnhof','gare')]
def place(r):
  n=(r['names'] or{}).get('primary') or ''
  c=r['basic_category']
  if re.search(KIND_DE[0][0],n) and c not in('restaurant','bar','cafe','casual_eatery','parking'):return'mairie'
  if c=='train_station':return'gare' if re.search(KIND_DE[3][0],n) else None
  if c=='pharmacy_and_drug_store':return'pharmacie' if re.search(KIND_DE[1][0],n) else'commerce'
  if re.search(KIND_DE[2][0],n):return'boulangerie'
  if c=='fire_station':return'pompiers' if not re.search('(?i)jugend|verein',n) else None
  return cat(r)
# Lieux repris un par un d'après la photo aérienne officielle : (lat, lon) du bâtiment, genre, mur, toit
FIX=[(49.152697,6.836794,'h','#ffe59a','#bf6f4c'),(49.152529,6.836569,'s','#fff0bd',0)]
EXTRA=[('commerce','Tabac Express',49.15262,6.83692),('cafe','Grenz Café',49.152515,6.8366)]
POINT={'crossing','traffic_signals','stop','give_way','street_lamp','bus_stop','bench','fountain','fire_hydrant','post_box','water_tower','communication_tower','recycling'}
def tile(ij):
  i,j=ij;la,lo=i*LA,j*LO;cell=box(lo,la,lo+LO,la+LA)
  if not LAND.intersects(cell):return
  own=LAND.intersection(cell);kx=111320*math.cos(math.radians(la));P=lambda x,y,z=None:((x-lo)*kx,(y-la)*110540)
  M=transform(P,own)
  def pick(t):
    for q in TREE[t].query(cell,'intersects'):
      r,g=RAW[t][q];yield r,g
  def enc(cs):
    o=[];px=py=0
    for x,y in cs:
      a,b=round(x*10),round(y*10);o+=[a-px,b-py];px,py=a,b
    return o
  polys=lambda g:[p for p in getattr(g,'geoms',[g]) if p.geom_type=='Polygon' and p.area>1] if not g.is_empty else[]
  lines=lambda g:[p for p in getattr(g,'geoms',[g]) if p.geom_type=='LineString' and p.length>2] if not g.is_empty else[]
  mine=lambda g:(lambda c:la<=c.y<la+LA and lo<=c.x<lo+LO and LAND.contains(c))(g if g.geom_type=='Point' else g.centroid)
  area=lambda g:make_valid(transform(P,make_valid(g))).intersection(M)
  o=dict(lat=la,lon=lo,b=[],w=[],a=[],l=[],n=[],p=[],t=[],c=[])
  for r,g in pick('building'):
    if r['is_underground'] or not mine(g):continue
    for q in polys(make_valid(transform(P,g))):
      if q.area<9:continue
      q=q.simplify(.25)
      c=g.centroid;fix=next((f for f in FIX if math.hypot((c.y-f[0])*110540,(c.x-f[1])*72700)<6),None)
      if fix:o['b'].append([fix[2],round((r['height'] or 0)*10),0,fix[4],fix[3],enc(q.exterior.coords[:-1])]);continue
      o['b'].append([kind(r),round((r['height'] or (r['num_floors'] or 0)*3)*10),r['roof_shape'] or 0,r['roof_color'] or 0,r['facade_color'] or 0,enc(q.exterior.coords[:-1])])
  for r,g in pick('segment'):
    k=W.get(r['class'])
    if k is None or r['subtype']=='water':continue
    fl=[v for x in(r['road_flags'] or[])+(r['rail_flags'] or[]) for v in x['values']]
    if 'is_tunnel' in fl or 'is_abandoned' in fl or r['level_rules'] and any(x['value'] for x in r['level_rules']):continue
    for q in lines(transform(P,g).intersection(M)):
      if k==4 and q.length<12:continue
      o['w'].append([k,(r['names'] or{}).get('primary') or 0,enc(q.simplify(.4).coords)])
  for t,T in(('land_use',LU),('land',NATURE)):
    for r,g in pick(t):
      if r['class'] in T and'olygon' in g.geom_type:
        for q in polys(area(g).simplify(1.5)):
          if q.area>40:o['a'].append([T[r['class']]]+[enc(x.coords[:-1]) for x in[q.exterior,*(h for h in q.interiors if h.length>30)]])
      elif r['class']=='tree' and mine(g):x,y=P(g.x,g.y);o['n'].append(['tree',round(x*10),round(y*10)])
      elif r['class']=='tree_row':
        for q in lines(transform(P,g).intersection(M)):o['l'].append(['treerow',enc(q.simplify(1).coords)])
  for r,g in pick('water'):
    if'olygon' in g.geom_type and r['class'] not in('swimming_pool','wastewater'):
      w=area(g).simplify(1.5)
      if w.area>40000:w=split(w)
      for q in polys(w):
        if q.area>60:o['a'].append([7]+[enc(x.coords[:-1]) for x in[q.exterior,*(h for h in q.interiors if h.length>30)]])
    elif r['class'] in('stream','river','canal') and'Line' in g.geom_type:
      for q in lines(transform(P,g).intersection(M)):o['l'].append(['river' if r['class']!='stream' else'stream',enc(q.simplify(1).coords)])
  for r,g in pick('infrastructure'):
    c=r['class'];tags=dict(r['source_tags'] or[])
    if c in POINT:
      if not mine(g) or c=='crossing' and tags.get('crossing')=='unmarked' or tags.get('crossing:markings')=='no':continue
      q=g if g.geom_type=='Point' else g.centroid;x,y=P(q.x,q.y);o['n'].append([c,round(x*10),round(y*10)])
      if c=='crossing' and(tags.get('crossing')=='traffic_signals' or tags.get('crossing:signals')=='yes'):o['n'].append(['traffic_signals',round(x*10),round(y*10)])
    elif c in('hedge','wall','city_wall','retaining_wall','fence') and g.geom_type!='Point':
      q=g.boundary if'olygon' in g.geom_type else g
      for q in lines(transform(P,q).intersection(M)):o['l'].append(['wall' if'wall' in c else c,enc(q.simplify(.4).coords)])
    elif c=='parking' and'olygon' in g.geom_type:
      for q in polys(area(g)):o['a'].append([9,enc(q.simplify(.5).exterior.coords[:-1])])
  for r,g in pick('place'):
    c=place(r)
    if c and mine(g) and(r['confidence'] or 0)>=(.85 if c=='commerce' else .6) and r['basic_category']!='winery' and r.get('operating_status')!='permanently_closed':
      x,y=P(g.x,g.y);o['p'].append([c,r['names']['primary'][:32],round(x*10),round(y*10)])
  for c,n,y,x in EXTRA:
    if la<=y<la+LA and lo<=x<lo+LO:x,y=P(x,y);o['p'].insert(0,[c,n,round(x*10),round(y*10)])
  for r,g in pick('division'):
    if r['subtype'] in('locality','neighborhood','macrohood') and r.get('class') in('village','town','city',None) and mine(g):x,y=P(g.x,g.y);o['t'].append([r['names']['primary'],round(x*10),round(y*10)])
  s=json.dumps(o,ensure_ascii=False,separators=(',',':'));open(f'{OUT}{i}_{j}.json','w').write(s)
  return f'{i}_{j}',len(s),{k:len(v) for k,v in o.items() if isinstance(v,list)}
HALF={'motorway':6.2,'trunk':5.5,'primary':5,'secondary':5,'tertiary':4.4,'motorway_link':3.4,'trunk_link':3.4,'residential':3.6,'unclassified':3.4,'living_street':3,'service':2.4,'track':1.9}
def bridges():
  # ponts du côté allemand : genre (voir W), demi-largeur (dm), points (lat, lon) ; morceaux bout à bout recollés
  from shapely.ops import linemerge,substring
  G={}
  for r,g in RAW['segment']:
    if r['subtype']=='water' or'Line' not in g.geom_type or not any('is_bridge' in f['values'] for f in(r['road_flags'] or[])+(r['rail_flags'] or[])) or not LAND.contains(g.interpolate(.5,True)):continue
    k=5 if r['subtype']=='rail' else W.get(r['class'],2 if r['class'].endswith('_link') else 4)
    for f in(r['road_flags'] or[])+(r['rail_flags'] or[]):
      if'is_bridge' in f['values']:a,b=f['between'] or(0,1);G.setdefault((k,round((2.6 if k==5 else HALF.get(r['class'],1.7))*10)),[]).append(substring(g,a,b,normalized=True))
  out=[]
  for(k,h),L in G.items():
    m=linemerge([l for l in L if l.length]) if len(L)>1 else L[0]
    for l in list(m.geoms) if m.geom_type.startswith('Multi') else[m]:
      c=[(x,y) for x,y,*_ in l.simplify(.000005).coords]
      if sum(math.hypot((a-e)*72700,(b-f)*110540) for(a,b),(e,f) in zip(c,c[1:]))>9:out.append([k,h,[round(v,6) for x,y in c for v in(y,x)]])
  json.dump(out,open(OUT+'ponts.json','w'),separators=(',',':'));print(len(out),'ponts')
if __name__=='__main__':
  os.makedirs(OUT,exist_ok=True)
  jobs=[(i,j) for i in range(math.floor(B[1]/LA),math.ceil(B[3]/LA)) for j in range(math.floor(B[0]/LO),math.ceil(B[2]/LO))]
  with Pool(4) as p:R=[r for r in p.imap_unordered(tile,jobs) if r]
  # contour du pays dans la zone, pour savoir de quel côté de la frontière on roule
  edge=max(getattr(LAND.intersection(box(*B)).simplify(.00004),'geoms',[LAND.intersection(box(*B)).simplify(.00004)]),key=lambda g:g.area)
  json.dump(dict(tiles=sorted(r[0] for r in R),edge=[[round(y,5),round(x,5)] for x,y in edge.exterior.coords[:-1]]),open(OUT+'index.json','w'),separators=(',',':'))
  bridges();tot={}
  for _,_,c in R:
    for k,v in c.items():tot[k]=tot.get(k,0)+v
  print(len(R),'cases',sum(r[1] for r in R)//1000,'ko',max(r[1] for r in R)//1000,tot)
