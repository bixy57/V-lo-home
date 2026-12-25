# Tracé du marathon de Gand, reconstitué d'après des descriptions publiques (le GPX officiel n'est pas accessible d'ici).
# BRouter relie les points de passage à pied ; le tour du stade est ajouté à la main. Produit public/routes/gand-1 à 4.gpx, sans altitude.
import json,urllib.request,math,sys,os,time
A=[ # 1 : ouest et nord, jusqu'au Vlasmarkt (10 km)
 (51.0502,3.6872),(51.0552,3.6872),(51.0535,3.7000),(51.0573,3.7065),(51.0545,3.7165),(51.05388,3.7206),(51.0542,3.7223),(51.0542,3.7253),(51.0556,3.7274),(51.0572,3.7303),(51.0645,3.7343),(51.0708,3.7328),(51.0652,3.7364),(51.0600,3.7392),(51.0568,3.7355),(51.0567,3.7329),(51.0559,3.7282)]
B=[ # 2 et 3 : la Visserij, l'Escaut, les Gentbrugse Meersen, retour par le Keizerpark, puis l'Escaut jusqu'au Ringvaart et le Liedermeerspark
 (51.0559,3.7282),(51.0530,3.7352),(51.0475,3.7386),(51.0428,3.7432),(51.0448,3.7535),(51.0466,3.7640),(51.0480,3.7730),(51.0468,3.7850),(51.0395,3.7920),(51.0380,3.7835),(51.0300,3.7760),(51.0330,3.7715),(51.0385,3.7725),(51.0430,3.7640),(51.0428,3.7432),
 (51.0370,3.7375),(51.0320,3.7362),(51.0200,3.7447),(51.0125,3.7405),(51.0130,3.7455),(51.0190,3.7470),(51.0205,3.7449),(51.0320,3.7362)]
C=[(51.0320,3.7362),(51.0350,3.7331),(51.0290,3.7345),(51.0238,3.7341)]
D=[ # 4 : après le stade, l'Escaut, la Muinkschelde, De Krook, Vooruit, la Bijloke, et les quais jusqu'au Topsporthal
 (51.0186,3.7349),(51.0230,3.7440),(51.0350,3.7331),(51.0386,3.7301),(51.0443,3.7288),(51.0484,3.7288),(51.0475,3.7270),(51.0455,3.7228),(51.0436,3.7193),(51.0424,3.7128),(51.0440,3.7051),(51.0470,3.6975),(51.0493,3.6862)]
PROFIL='''---context:global
assign validForFoot = true
assign turnInstructionMode = 0
---context:way
assign turncost = 6
assign initialcost = 0
assign costfactor
  switch highway= 100000
  switch highway=motorway|motorway_link|trunk|trunk_link|construction|proposed 100000
  switch access=private|no 100000
  switch highway=steps 25
  switch highway=track|bridleway 1.6
  switch highway=path|footway 1.25
  switch highway=service 1.4
  switch highway=corridor|platform 5
  1
---context:node
assign initialcost = switch access=private|no 100000 0
'''
_id=None
def profil():
  global _id
  if not _id:
    r=json.load(urllib.request.urlopen(urllib.request.Request('https://brouter.de/brouter/profile',PROFIL.encode()),timeout=30))
    if r.get('error'):raise SystemExit(r['error'])
    _id=r['profileid']
  return _id
def leg(p):
  u='https://brouter.de/brouter?lonlats='+'|'.join(f'{b},{a}' for a,b in p)+f'&profile={profil()}&alternativeidx=0&format=geojson'
  for k in range(3):
    try:f=json.load(urllib.request.urlopen(u,timeout=40))['features'][0];break
    except Exception as e:
      if k==2:raise RuntimeError(f'{p}: {getattr(e,"read",lambda:e)()}')
      time.sleep(2)
  return f
def clean(g):
  """retire les allers-retours dans les culs-de-sac"""
  o=[]
  for q in g:
    q=(round(q[1],6),round(q[0],6))
    if o and o[-1]==q:continue
    if len(o)>1 and o[-2]==q:o.pop();continue
    o.append(q)
  return o
KX=111320*math.cos(math.radians(51.04))
dist=lambda a,b:math.hypot((a[0]-b[0])*110540,(a[1]-b[1])*KX)
length=lambda p:sum(map(dist,p,p[1:]))
# ---------- Tour de la pelouse du stade : entrée par l'angle nord, sortie par l'angle est ----------
ST=(51.016073,3.733821,.728,.686)
def st(u,v):
  a,o,x,z=ST;return(round(a-(u*z+v*x)/110540,6),round(o+(u*x-v*z)/KX,6))
def lap():
  U,V,R=58,41,9;q=[]
  for cu,cv,a0 in((-U+R,V-R,180),(U-R,V-R,90)):q+=[(cu+R*math.cos(math.radians(a0-t)),cv+R*math.sin(math.radians(a0-t))) for t in(0,30,60,90)]
  return[st(*p) for p in[(-96,-86),(-76,-62),(-U,-V+R),*q,(U,-V+R),(76,-62),(96,-86)]]
def join(*P):
  o=[]
  for p in P:o+=[q for q in p if not o or q!=o[-1]]
  return o
def dense(p,s=12):
  o=[p[0]]
  for a,b in zip(p,p[1:]):
    n=max(1,round(dist(a,b)/s));o+=[(a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n) for i in range(1,n+1)]
  return o
def soft(p,k=2):
  """arrondit les angles vifs, comme un coureur"""
  for _ in range(k):p=[p[0],*[((a[0]+2*b[0]+c[0])/4,(a[1]+2*b[1]+c[1])/4) for a,b,c in zip(p,p[1:],p[2:])],p[-1]]
  return p
def route():
  from concurrent.futures import ThreadPoolExecutor as T
  L=lap();E=[(51.0238,3.7341),L[0]];d=[L[-1],*D[1:]]
  profil()
  with T(3) as ex:r=list(ex.map(lambda q:clean(leg(q)['geometry']['coordinates']),[A,B,C,E,d]))
  return join(r[0],r[1],r[2],r[3],L,r[4]),r
def alti(p):
  """Relief laser de la Flandre (DHMV II, 1 m), lissé ; sur un pont, la ligne droite entre ses deux bouts."""
  import io,pickle,numpy as np
  from PIL import Image
  from shapely import wkb,STRtree
  from shapely.geometry import Point
  M=20037508.342789244;X=lambda o:o/180*M;Y=lambda a:math.log(math.tan(math.pi/4+math.radians(a)/2))/math.pi*M
  la=[q[0] for q in p];lo=[q[1] for q in p];x0,x1,y0,y1=X(min(lo))-50,X(max(lo))+50,Y(min(la))-50,Y(max(la))+50;W,H=2000,2000
  u=f'https://geo.api.vlaanderen.be/DHMV/wcs?SERVICE=WCS&VERSION=1.0.0&REQUEST=GetCoverage&COVERAGE=DHMVII_DTM_1m&CRS=EPSG:3857&BBOX={x0},{y0},{x1},{y1}&WIDTH={W}&HEIGHT={H}&FORMAT=GeoTIFF'
  g=np.array(Image.open(io.BytesIO(urllib.request.urlopen(u,timeout=100).read())));g=np.where((g>-20)&(g<200),g,np.nan)
  z=np.array([np.nanmedian(g[max(0,j-1):j+2,max(0,i-1):i+2]) if np.isfinite(g[max(0,j-1):j+2,max(0,i-1):i+2]).any() else np.nan for a,o in p for i,j in[(int((X(o)-x0)/(x1-x0)*W),int((y1-Y(a))/(y1-y0)*H))]])
  B=[wkb.loads(r['geometry']) for r in pickle.load(open('segment.pkl','rb')) if r['subtype']=='road' and any('is_bridge' in f['values'] and f['between'] is None for f in r['road_flags'] or[])]
  W=[wkb.loads(r['geometry']) for r in pickle.load(open('water.pkl','rb')) if r['class'] in('river','canal','dock','basin','stream') or r['subtype'] in('river','canal')];W=[w for w in W if w.geom_type!='LineString']
  tb,tw=STRtree(B),STRtree(W);on=np.array([len(tb.query(Point(o,a),'dwithin',5e-5))>0 or len(tw.query(Point(o,a),'intersects'))>0 for a,o in p])
  for _ in range(2):on=on|np.roll(on,1)|np.roll(on,-1)
  on[0]=on[-1]=False;i=np.arange(len(p));ok=~on&np.isfinite(z);z=np.interp(i,i[ok],z[ok])
  k=np.hanning(17);k/=k.sum();return np.convolve(np.pad(z,8,'edge'),k,'valid'),int(on.sum())
if __name__=='__main__':
  p,r=route();p=soft(dense(p));T=length(p);print('total',round(T),[round(length(x)) for x in r])
  if '--ecrire' in sys.argv: # à lancer dans le dossier des .pkl
    if T<42195:raise SystemExit('trop court')
    z,n=alti(p);print('altitudes',round(z.min(),1),round(z.max(),1),'points sur un pont',n)
    out=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../public/routes/gand-%d.gpx');s=0;k=0;cur=[(*p[0],z[0])];Q=42195/4;pt=lambda q:f'<trkpt lat="{q[0]:.6f}" lon="{q[1]:.6f}"><ele>{q[2]:.1f}</ele></trkpt>\n'
    for i in range(1,len(p)):
      a,b=(*p[i-1],z[i-1]),(*p[i],z[i]);l=dist(a,b)
      while k<4 and s+l>=Q*(k+1):
        f=(Q*(k+1)-s)/l;m=tuple(u+(v-u)*f for u,v in zip(a,b));cur.append(m);k+=1
        open(out%k,'w').write(f'<?xml version="1.0"?>\n<gpx version="1.1" creator="Velo Maison"><trk><name>Marathon de Gand {k}/4</name><trkseg>\n'+''.join(map(pt,cur))+'</trkseg></trk></gpx>\n')
        up=sum(max(0,v[2]-u[2]) for u,v in zip(cur,cur[1:]));print(k,'coupe',[round(v,5) for v in m[:2]],'D+',round(up),'pente max %',round(max(abs(v[2]-u[2])/max(3,dist(u,v)) for u,v in zip(cur,cur[1:]))*100,1));cur=[m]
      if k==4:break
      s+=l;cur.append((*p[i],z[i]))
