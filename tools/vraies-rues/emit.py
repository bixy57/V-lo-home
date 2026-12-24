# Données réelles (Overture Maps, tiré d'OpenStreetMap) -> fichiers compacts de l'appli : public/real/<id>.json
import pickle,glob,re,json,math,sys
from shapely import wkb,STRtree,make_valid
from shapely.geometry import LineString,Point
from shapely.ops import transform
D='../../public/'
L=lambda t:pickle.load(open(t+'.pkl','rb'))
RAW={t:[(r,wkb.loads(r['geometry'])) for r in L(t)] for t in('building','segment','infrastructure','land_use','land','water','place','division')}
TREE={t:STRtree([g for _,g in v]) for t,v in RAW.items()}
HOUSE={'house','detached','residential','semidetached_house','terrace','bungalow','farm','cabin','hut','allotment_house'}
def kind(r):
  c,s=r['class'],r['subtype']
  if c in('garage','garages','shed','service','carport','outbuilding','toilets','transformer_tower','static_caravan','allotment_house','kiosk'):return'd'
  if c in('roof','shelter'):return'r'
  if c in HOUSE:return'h'
  if c in('apartments','dormitory','hotel'):return'a'
  if c in('church','chapel','cathedral'):return'c'
  if c=='fire_station':return'f'
  if c=='train_station':return'g'
  if c in('retail','commercial','supermarket'):return's'
  if c in('school','kindergarten','college','university') or s=='education':return'e'
  if s in('industrial','agricultural') or c in('hangar','warehouse','barn','stable','greenhouse','storage_tank'):return'i'
  if s in('civic','medical','entertainment','military','transportation','religious') or c in('office','government','public'):return'p'
  return 0
W={'primary':2,'secondary':2,'tertiary':2,'trunk':2,'motorway':2,'residential':1,'unclassified':1,'living_street':1,'service':0,'unknown':0,'pedestrian':0,'track':3,'cycleway':4,'footway':4,'standard_gauge':5,'narrow_gauge':5,'light_rail':5,'tram':5}
LU={'residential':0,'commercial':0,'retail':0,'industrial':1,'railway':1,'construction':1,'meadow':3,'farmland':4,'farmyard':1,'vineyard':5,'orchard':6,'grass':8,'pitch':8,'park':8,'garden':8,'playground':8,'cemetery':10,'allotments':8,'camp_site':8,'recreation_ground':8,'school':0,'hospital':0,'pedestrian':9,'quarry':11}
LA={'forest':2,'wood':2,'scrub':11,'heath':11,'grassland':3,'meadow':3,'bare_rock':11,'scree':11,'grass':8}
SHOP={'restaurant','casual_eatery','bar','cafe','coffee_shop','fast_food_restaurant','food_and_beverage_store','fashion_and_apparel_store','hardware_home_and_garden_store','flowers_and_gifts_store','books_music_and_video_store','electronics_store','sporting_goods_store','toys_and_games_store','laundry_service','brewery','winery','discount_store','bakery','eyewear_store','convenience_store','supermarket','grocery_store'}
def cat(r):
  c=r['basic_category'];n=r['names']['primary'] if r['names'] else '';h=(r['taxonomy'] or{}).get('hierarchy') or[]
  if re.match(r'(?i)(mairie|h[ôo]tel de ville)\b',n):return'mairie'
  if c=='fire_station':return'pompiers' if not re.search('(?i)amicale|jeunes|union',n) else None
  if c=='police_station':return'gendarmerie' if re.search('(?i)gendarm',n) else'police'
  if c=='train_station' and re.match('(?i)gare',n):return'gare'
  if c=='gas_station':return'essence'
  if c=='pharmacy_and_drug_store' and re.search('(?i)pharmacie',n):return'pharmacie'
  if c in('elementary_school','high_school') :return'ecole'
  if c in('hotel',):return'hotel'
  if c=='bank_or_credit_union':return'banque'
  if re.search('(?i)boulanger|bakery',n+' '.join(h)):return'boulangerie'
  if c in('bar','cafe','coffee_shop'):return'cafe'
  if c in('restaurant','casual_eatery','fast_food_restaurant'):return'restaurant'
  if c in SHOP:return'commerce'
def split(g,s=500): # rivière coupée en biefs : chacun a son niveau
  from shapely.geometry import box,MultiPolygon
  a,b,c,d=g.bounds;o=[]
  for i in range(int(a//s),int(c//s)+1):
    for j in range(int(b//s),int(d//s)+1):
      q=g.intersection(box(i*s,j*s,i*s+s,j*s+s));o+=[p for p in getattr(q,'geoms',[q]) if p.geom_type=='Polygon' and p.area>60]
  return MultiPolygon(o)
def go(f,zone=None,plus=None,extra=None,city=None):
  # city : centres-villes au sol pavé ; zone : contour (lon, lat) livré en entier en plus du bord de route ; plus(contour, objet, genre) : genre, couleurs et détails d'un bâtiment, ou None pour l'écarter ; extra(P, enc) : lieux modélisés à part
  id=f.split('/')[-1][:-4];pts=[(float(b),float(a)) for a,b in re.findall(r'lat="([\d.]+)" lon="([\d.]+)"',open(f).read())]
  lon,lat=pts[0];kx=111320*math.cos(math.radians(lat));kz=110540
  P=lambda x,y,z=None:((x-lon)*kx,(y-lat)*kz)
  ll=LineString(pts);line=LineString([P(*p) for p in pts]);buf=line.simplify(3).buffer(135);wide=line.simplify(8).buffer(430,quad_segs=3)
  near=ll.simplify(.00005).buffer(.0065);area=transform(P,zone) if zone else None
  city=transform(P,city) if city else None
  road=line.buffer(3.7) # la chaussée du parcours reste dégagée
  if zone:near=near.union(zone);buf=buf.union(area)
  def pick(t):
    for i in TREE[t].query(near,'intersects'):
      r,g=RAW[t][i];yield r,transform(P,g)
  def enc(cs):
    o=[];px=py=0
    for x,y in cs:
      a,b=round(x*10),round(y*10);o+=[a-px,b-py];px,py=a,b
    return o
  polys=lambda g:[p for p in(getattr(g,'geoms',[g])) if p.geom_type=='Polygon' and p.area>1] if not g.is_empty else[]
  lines=lambda g:[p for p in(getattr(g,'geoms',[g])) if p.geom_type=='LineString' and p.length>2] if not g.is_empty else[]
  o=dict(v=1,lat=lat,lon=lon,len=round(line.length),b=[],w=[],a=[],l=[],n=[],p=[],t=[],c=[])
  if city is not None:o['a']+=[[13,enc(x.exterior.coords[:-1])] for x in polys(city)]
  for r,g in pick('building'):
    if r['is_underground']:continue
    for q in polys(make_valid(g)):
      d=q.distance(line)
      full=area is not None and area.intersects(q)
      if not full and(d>(420 if kind(r)=='c' else 165) or(d>100 and q.area<70)) or q.area<9:continue
      q=q.simplify(.25)
      e=[kind(r),round((r['height'] or (r['num_floors'] or 0)*3)*10),r['roof_shape'] or 0,r['roof_color'] or 0,r['facade_color'] or 0,enc(q.exterior.coords[:-1])]
      if plus:
        e=plus(q,r,e,P)
        if not e:continue
      o['b'].append(e)
  for r,g in pick('segment'):
    k=W.get(r['class'])
    if k is None or r['subtype']=='water':continue
    fl=[v for x in(r['road_flags'] or[])+(r['rail_flags'] or[]) for v in x['values']]
    if 'is_tunnel' in fl or 'is_abandoned' in fl or r['level_rules'] and any(x['value'] for x in r['level_rules']):continue
    for q in lines(g.intersection(buf if k<3 else line.simplify(3).buffer(80))):
      if k==4 and q.length<12:continue
      o['w'].append([k,(r['names'] or{}).get('primary') or 0,enc(q.simplify(.4).coords)])
  for r,g in pick('land'):
    if r['class']=='saddle' and r['names'] and dict(r['source_tags'] or[]).get('mountain_pass')=='yes' and g.distance(line)<140:o['c'].append([r['names']['primary'],r['elevation'] or 0,round(g.x*10),round(g.y*10)])
  for t,M in(('land_use',LU),('land',LA)):
    for r,g in pick(t):
      if r['class'] in M and'olygon' in g.geom_type:
        for q in polys(make_valid(g).intersection(wide).simplify(2)):
          if extra and r['class']=='pedestrian':
            for w in polys(q.difference(road)):o['a'].append([12,enc(w.exterior.coords[:-1])])
          elif city is not None and M[r['class']]==0 and q.intersects(city):
            for w,v in((polys(q.intersection(city)),13),(polys(q.difference(city)),0)):o['a']+=[[v,enc(x.exterior.coords[:-1])] for x in w if x.area>40]
          elif q.area>40:o['a'].append([M[r['class']]]+[enc(x.coords[:-1]) for x in[q.exterior,*q.interiors] if x.length>30])
      elif r['class'] in('tree',) and g.distance(line)<60:o['n'].append(['tree',round(g.x*10),round(g.y*10)])
      elif r['class']=='tree_row':
        for q in lines(g.intersection(line.simplify(3).buffer(80))):o['l'].append(['treerow',enc(q.simplify(1).coords)])
  for r,g in pick('water'):
    if'olygon' in g.geom_type and r['class'] not in('swimming_pool','wastewater'):
      g=make_valid(g).intersection(wide).simplify(1.5)
      if extra and g.area>40000:g=split(g)
      for q in polys(g):
        if q.area>60:o['a'].append([7]+[enc(x.coords[:-1]) for x in[q.exterior,*q.interiors] if x.length>30])
    elif r['class'] in('stream','river','canal'):
      for q in lines(g.intersection(line.simplify(3).buffer(110))):o['l'].append(['river' if r['class']!='stream' else'stream',enc(q.simplify(1).coords)])
  N={'crossing':8,'traffic_signals':22,'stop':9,'give_way':9,'street_lamp':40,'bus_stop':14,'bench':25,'fountain':40,'fire_hydrant':15,'post_box':15,'water_tower':400,'communication_tower':400,'recycling':25}
  for r,g in pick('infrastructure'):
    c=r['class']
    if c in N:
      p=g if g.geom_type=='Point' else g.centroid
      if p.distance(line)>N[c]:continue
      tags=dict(r['source_tags'] or[])
      if c=='crossing' and tags.get('crossing')=='unmarked' or tags.get('crossing:markings')=='no':continue
      if c=='traffic_signals':pass
      o['n'].append([c,round(p.x*10),round(p.y*10)])
      if c=='crossing' and(tags.get('crossing')=='traffic_signals' or tags.get('crossing:signals')=='yes'):o['n'].append(['traffic_signals',round(p.x*10),round(p.y*10)])
    elif c in('hedge','wall','city_wall','retaining_wall','fence') and g.geom_type!='Point':
      g=g.boundary if'olygon' in g.geom_type else g
      for q in lines(g.intersection(line.simplify(3).buffer(60))):o['l'].append(['wall' if'wall' in c else c,enc(q.simplify(.4).coords)])
    elif c=='parking' and'olygon' in g.geom_type:
      for q in polys((make_valid(g).difference(road) if extra else make_valid(g)).intersection(buf)):o['a'].append([12 if city is not None and q.area>2500 and city.contains(q) else 9,enc(q.simplify(.5).exterior.coords[:-1])])
  for r,g in pick('place'):
    c=cat(r)
    if c and(r['confidence'] or 0)>=(.85 if c=='commerce' else .6) and r['basic_category']!='winery' and g.distance(line)<(45 if c in('commerce','restaurant','cafe','boulangerie','banque','pharmacie','hotel') else 90) and r.get('operating_status')!='permanently_closed':o['p'].append([c,r['names']['primary'][:32],round(g.x*10),round(g.y*10)])
  for r,g in pick('division'):
    if r['subtype']=='locality' and r.get('class') in('village','town','city',None):o['t'].append([r['names']['primary'],round(g.x*10),round(g.y*10)])
  if extra:o['m']=extra(P,enc)
  s=json.dumps(o,ensure_ascii=False,separators=(',',':'));open(D+f'real/{id}.json','w').write(s)
  import gzip
  return id,dict(lat=lat,lon=lon,len=o['len'],via=[[round(pts[len(pts)*q//8][1],5),round(pts[len(pts)*q//8][0],5)] for q in range(1,8)]),{k:len(v) for k,v in o.items() if isinstance(v,list)},len(s)//1000,len(gzip.compress(s.encode()))//1000
if __name__=='__main__':
  from multiprocessing import Pool
  with Pool(4) as p:R=p.map(go,sorted(f for f in glob.glob(D+'routes/*.gpx') if 'demo-' not in f),chunksize=1) # les démos : ign.py
  old=json.load(open(D+'real/index.json'));old.update({r[0]:r[1] for r in R});json.dump(old,open(D+'real/index.json','w'))
  for r in R:print(*r)
