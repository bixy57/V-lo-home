# Parcours « démo » : mêmes données qu'emit.py, plus les vraies hauteurs (IGN BD TOPO), la couleur des toits vue d'avion (IGN BD ORTHO)
# et les contours des monuments modélisés dans src/landmarks.ts. Licence ouverte Etalab.
import json,math,re,os,io,time,sys,urllib.request,concurrent.futures as cf
from shapely.geometry import shape,LineString,Polygon,Point,box
from shapely.ops import transform
from shapely import STRtree
ID='demo-michael';GPX=f'../../public/routes/{ID}.gpx'
VILLAGE=box(6.146,49.036,6.172,49.048)          # commune de départ, livrée en entier
CENTRE=box(6.163,49.112,6.185,49.126)           # Metz : pierre de Jaumont
PAM=box(6.045,48.895,6.063,48.912)
line=LineString([(float(b),float(a)) for a,b in re.findall(r'lat="([\d.]+)" lon="([\d.]+)"',open(GPX).read())])
def get(u,n=5):
  for k in range(n):
    try:return urllib.request.urlopen(u,timeout=60).read()
    except Exception:
      if k==n-1:raise
      time.sleep(2*k+1)
def bdtopo():
  if os.path.exists('bdt.json'):return json.load(open('bdt.json'))
  T={(round((y+a)//.01*.01,3),round((x+b)//.01*.01,3)) for x,y in line.coords for a in(-.004,0,.004) for b in(-.006,0,.006)}
  def tile(t):
    la,lo=t;out=[]
    while 1:
      d=json.loads(get(f'https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=BDTOPO_V3:batiment&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&COUNT=5000&STARTINDEX={len(out)}&SORTBY=cleabs&BBOX={la},{lo},{la+.01},{lo+.01},urn:ogc:def:crs:EPSG::4326'))['features'];out+=d
      if len(d)<5000:return out
  with cf.ThreadPoolExecutor(6) as ex:R={f['id']:f for o in ex.map(tile,T) for f in o}
  json.dump(list(R.values()),open('bdt.json','w'));return list(R.values())
flat=lambda g:transform(lambda x,y,z=None:(x,y),g)
BD=bdtopo();G=[flat(shape(f['geometry'])) for f in BD];T=STRtree(G)
def roofs():
  if os.path.exists('roofs.json'):return json.load(open('roofs.json'))
  from PIL import Image,ImageDraw
  near=line.simplify(.00003).buffer(.0021).union(VILLAGE);S=.005;tiles={}
  for i in T.query(near,'intersects'):c=G[i].centroid;tiles.setdefault((int(c.x/S),int(c.y/S)),[]).append(i)
  def tile(t):
    (a,b),ids=t;x0,y0=a*S-.0004,b*S-.0004;x1,y1=(a+1)*S+.0004,(b+1)*S+.0004;W=1060;H=int(W*(y1-y0)*110540/((x1-x0)*72950));o={}
    im=Image.open(io.BytesIO(get(f'https://data.geopf.fr/wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=HR.ORTHOIMAGERY.ORTHOPHOTOS&STYLES=&CRS=EPSG:4326&BBOX={y0},{x0},{y1},{x1}&WIDTH={W}&HEIGHT={H}&FORMAT=image/jpeg'))).convert('RGB')
    for i in ids:
      P=[[((x-x0)/(x1-x0)*W,(y1-y)/(y1-y0)*H) for x,y in p.exterior.coords] for p in getattr(G[i],'geoms',[G[i]])]
      xs=[x for p in P for x,_ in p];ys=[y for p in P for _,y in p];bx=(max(0,int(min(xs))),max(0,int(min(ys))),min(W,int(max(xs))+2),min(H,int(max(ys))+2))
      if bx[2]-bx[0]<2 or bx[3]-bx[1]<2:continue
      m=Image.new('L',(bx[2]-bx[0],bx[3]-bx[1]));d=ImageDraw.Draw(m)
      for p in P:d.polygon([(x-bx[0],y-bx[1]) for x,y in p],fill=255)
      px=sorted((v for v,a in zip(im.crop(bx).getdata(),m.getdata()) if a),key=sum);n=len(px)
      if n<8:continue
      px=px[int(n*.55):int(n*.9)+1] # versant éclairé
      o[BD[i]['properties']['cleabs']]=[round(sum(v[k] for v in px)/len(px)) for k in range(3)]
    return o
  C={}
  with cf.ThreadPoolExecutor(6) as ex:
    for o in ex.map(tile,tiles.items()):C.update(o)
  json.dump(C,open('roofs.json','w'));return C
ROOF=roofs()

# ---- Monuments : origine (lat, lon) et contours en mètres (x vers l'est, y vers le nord) ----
def loc(q,la,lo,s=.5):
  k=111320*math.cos(math.radians(la));return transform(lambda x,y:((x-lo)*k,(y-la)*110540),q).simplify(s)
def geo(pts,la,lo): # contour relevé en mètres (x est, z sud) -> degrés
  k=111320*math.cos(math.radians(la));return Polygon([(lo+x/k,la-z/110540) for x,z in pts])
SQUARE=geo([((x-500)*.3,(y-500)*.3) for x,y in[(290,760),(430,680),(500,655),(700,575),(735,610),(640,870),(530,1010),(480,1000),(330,770)]],48.9034,6.0548)
# restaurants avant et après le Waves : emprise cartographiée, corrigée ou complétée (terrasses, stores) sur la photo aérienne, en mètres autour du bâtiment
R=lambda *q:[((x-250)*.14,(y-250)*.14) for x,y in q]
RESTOS=[(49.07894,6.104172,R((145,262),(220,352),(420,180),(350,108)),[]),(49.079237,6.104934,None,[R((253,108),(282,120),(270,160),(240,148)),R((290,85),(318,97),(305,138),(276,125))]),
  (49.079528,6.105451,None,[R((320,205),(365,183),(395,235),(350,258))]),(49.079242,6.102709,None,[R((165,325),(320,205),(345,245),(190,365)),R((285,160),(320,130),(372,190),(335,222))]),
  (49.078167,6.103357,None,[]),(49.078271,6.106813,None,[R((103,290),(140,270),(195,340),(155,378))]),(49.076999,6.105981,None,[]),(49.079782,6.101201,None,[]),(49.078482,6.101725,None,[]),
  (49.076478,6.101254,None,[R((290,365),(345,320),(368,350),(315,395))]),(49.076319,6.101088,None,[])]
GONE=[] # emprises retirées des bâtiments ordinaires
def extra(P,enc):
  import emit
  B=emit.RAW['building'];tr=emit.TREE['building'];o=[]
  def at(la,lo):
    for i in tr.query(Point(lo,la),'within'):return B[i][1]
  def put(id,la,lo,qs,z=()): # z : hauteur (m) de chaque contour
    x,y=P(lo,la);o.append([id,round(x*10),round(y*10),[round(h*10) for h in z],*[enc(q.exterior.coords[:-1]) for q in qs]])
  put('cuvry',49.04402,6.1592,[]);put('arry',48.99589,6.05857,[]);put('opera',49.12171,6.1727,[])
  put('cathedrale',49.12022,6.17565,[])
  la,lo=49.12064,6.17195;put('temple',la,lo,[loc(at(la,lo),la,lo)])
  la,lo=49.0820,6.1035;w=next(g for r,g in B if r['names'] and r['names']['primary']=='Waves')
  rib=[loc(q,la,lo,.4) for q in w.geoms];pav=[]
  for i in tr.query(Point(lo,la).buffer(.0042)):
    r,g=B[i];q=loc(g,la,lo,.4)
    if g.geom_type!='Polygon' or q.area<150 or r['class']=='supermarket' or q.centroid.y<-215 or q.centroid.x<-205 or math.hypot(q.centroid.x,q.centroid.y)>250:continue
    pav.append(q);GONE.append(g)
  put('waves',la,lo,rib+pav,[15.5]*len(rib)+[12 if q.area>3000 else 5.8 for q in pav])
  put('aqueduc',49.0653,6.08,[])
  la,lo=48.9034,6.0548;put('duroc',la,lo,[loc(SQUARE,la,lo,.1)])
  la,lo=49.0418,6.1540;e=next(G[i] for i in T.query(Point(6.1537,49.04215).buffer(.0004)) if G[i].area*8.06e9>2300);put('ehpad',la,lo,[loc(q,la,lo,.3) for q in getattr(e,'geoms',[e])],[4.2])
  la,lo=49.0785,6.1035;q=[];n=[]
  for a,b,own,more in RESTOS: # un contour de bâtiment, puis ses terrasses ; n : nombre de contours de chacun
    g=min((B[i][1] for i in tr.query(Point(b,a).buffer(.0006))),key=lambda g:g.distance(Point(b,a))+g.centroid.distance(Point(b,a)));GONE.extend([g]+[geo(m,a,b) for m in more+([own] if own else [])])
    q+=[loc(geo(own,a,b) if own else g,la,lo,.3)]+[loc(geo(m,a,b),la,lo,.1) for m in more];n.append(1+len(more))
  GONE.append(Point(6.10437,49.07868).buffer(.00006)) # petit pylône de façade, sans étage
  put('restos',la,lo,q,n)
  return o
RECENT=box(6.1475,49.0395,6.1553,49.0444) # quartier récent de Cuvry autour de l'EHPAD, sans date dans la BD TOPO : enduits clairs, fenêtres sans volets
def gone(q):return any(q.intersection(g).area>.4*q.area for g in GONE)

JAUMONT=['#eedcb0','#e6d0a0','#f2e4c2','#e2cda4','#efe2c6','#ead5a8'];PASTEL=['#f0e2c4','#e8cfa6','#f3ead8','#e6d9c0','#ecc9a4','#dfd6c6','#f1dcb4','#d9c8b0'];NEW=['#f6f5f1','#f0eee8','#f4efe2','#e2dfd8','#ebe4d4','#d9d8d4','#f7f4ec']
col=lambda c:'#%x%x%x'%tuple(round(max(0,min(255,v))/17) for v in c)
n=[0,0]
def plus(q,r,e,P):
  g=r['_g'] if '_g' in r else None
  import emit
  from shapely import wkb
  g=wkb.loads(r['geometry']);name=(r['names'] or{}).get('primary') or ''
  c=g.representative_point();n[0]+=1
  if gone(g) or name in('Waves','Cathédrale Saint-Étienne','Temple neuf','Église Saint-Arnould') or(name=='Église Saint-Martin' and c.y>49.04) or(name=='' and r['class']=='hospital' and c.distance(Point(6.1537,49.042))<.0006):return None
  best,ov=None,0
  for i in T.query(g,'intersects'):
    a=g.intersection(G[i]).area
    if a>ov:best,ov=i,a
  if best is None or ov<.35*g.area:
    return None if SQUARE.buffer(.0001).contains(c) else e
  n[1]+=1;p=BD[best]['properties'];h=p['hauteur'];lo,hi=p['altitude_minimale_toit'],p['altitude_maximale_toit'];use=p['usage_1'];nat=p['nature'];area=q.area;k=e[0]
  rise=hi-lo if hi and lo else -1
  if h is None and hi and p['altitude_minimale_sol']:h=hi-p['altitude_minimale_sol']
  if h and not lo and hi and p['altitude_minimale_sol'] and hi-p['altitude_minimale_sol']-h<12:rise=max(0,hi-p['altitude_minimale_sol']-h)
  year=int((p['date_d_apparition'] or '0')[:4]);old=CENTRE.contains(c) or PAM.contains(c);fl=p['nombre_d_etages'] or 0;flats=p['nombre_de_logements'] or 0
  if not k:
    if use=='Annexe' and area<90:k='d'
    elif nat in('Eglise','Chapelle'):k='c'
    elif use=='Agricole' or use=='Industriel':k='i'
    elif nat.startswith('Industriel'):k='s' if use=='Commercial et services' else'i'
    elif use=='Résidentiel':k='a' if(flats>5 and not old and(h or 0)>7) else'h'
  style=1 if year>=1978 and k in('h','a','d','s',0) else 0
  if not style and old and k in('h','a','p',0):style=3
  if RECENT.contains(c) and k in('h','a',0):style=1;k=k or'h'
  if CENTRE.contains(c) and k in('s','i') and(h or 0)>5:k,style='p',3
  if SQUARE.buffer(.00018).intersects(g) and area>45 and name!='Mairie de Pont-à-Mousson':style=2;k='h'
  if name in('Opéra-théâtre','Mairie de Pont-à-Mousson','Palais de Justice'):style=2 if name=='Opéra-théâtre' else 3;k='p'
  s=abs(hash((round(c.x*1e5),round(c.y*1e5))));w=e[4]
  if not w and k not in('i','s','c'):
    if CENTRE.contains(c):w=JAUMONT[s%6]
    elif PAM.contains(c):w=PASTEL[s%8]
    elif style==1:w=NEW[s%7]
  rc=ROOF.get(p['cleabs'])
  if rc:
    m=sum(rc)/3;f=min(1.35,max(1,95/max(20,m)))
    if rc[0]>rc[2]+12:t=[(v*.5+w*m/125*.5) for v,w in zip(rc,(178,108,76))] # tuile : on retire le voile bleuté de la photo
    else:t=[m+(v-m)*1.15 for v in rc]
    rc=col([v*f for v in t])
  if h and h>1.6:e=[k,round(h*10),e[2],rc or e[3],w,e[5],round(rise*10) if rise>=0 else -1,fl,style]
  else:e=[k,e[1],e[2],rc or e[3],w,e[5],round(rise*10) if rise>=0 else -1,fl,style] if style else [k,e[1],e[2],rc or e[3],w,e[5]]
  return e
if __name__=='__main__':
  import emit
  # les contours des monuments d'abord : ils écartent leurs bâtiments
  from shapely import affinity
  lon,lat=line.coords[0];kx=111320*math.cos(math.radians(lat));extra(lambda x,y,z=None:((x-lon)*kx,(y-lat)*110540),lambda c:[])
  r=emit.go(GPX,VILLAGE,plus,extra,box(6.1665,49.1135,6.1825,49.1245).union(box(6.0475,48.8985,6.0597,48.9065)));print(*r,n)
  f='../../public/real/index.json';x=json.load(open(f));x[ID]=r[1];json.dump(x,open(f,'w'))
