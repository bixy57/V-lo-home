# Emprises et volumes des monuments de Gand (Overture Maps, données OpenStreetMap, ODbL) -> src/ganddata.ts
# À lancer dans le dossier où tools/vraies-rues/get.py a rangé building.pkl, building_part.pkl et infrastructure.pkl.
import pickle,math,json,os
import numpy as np
from shapely import wkb,transform
S=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../src/ganddata.ts')
B={r['id'][:8]:r for r in pickle.load(open('building.pkl','rb'))};P=pickle.load(open('building_part.pkl','rb'));I=pickle.load(open('infrastructure.pkl','rb'))
WHO={'michel':'bc5f0154','nicolas':'75a2ad83','beffroi':'e6c57e7d','draps':'b8ae5cf2','bavon':'749b7740','gravensteen':'164a7ffe','stadshal':'5cc66daf','poste':'6cccb97a','topsporthal':'f7d29660','arena':'6514d612','boucherie':'77bf1754','jacques':'e0373005','pierre':'14892024','krook':'2f4d8772','stadhuis':'43ec1e74','anne':'4361e779','rabot':'e5de9e1e'}
ROW='6061b871 b943bdfe 30365658 a549bac4 150f958d c85602af a9c164a5 2f63b394 7e878a9e cc95d4d8 055716d1 c4b9f125 f486bd46 91441d2e 95f3cceb 72caf0d3 abe8087d b8b6aa7c f1d130cc 3402c73f 50c2c93e'.split()
def axis(m):
  q=list(m.minimum_rotated_rectangle.exterior.coords);a,b=max(((q[i],q[i+1]) for i in range(2)),key=lambda s:math.dist(*s));l=math.dist(a,b);x,z=(b[0]-a[0])/l,(b[1]-a[1])/l
  return(-x,-z) if x<0 else(x,z)
def ring(g,f,tol):
  g=max(g.geoms,key=lambda e:e.area) if g.geom_type!='Polygon' else g
  return[[round(float(x),1),round(float(y),1)] for x,y in transform(g,f).simplify(tol).exterior.coords[:-1]]
out={}
for k,i in [*WHO.items(),*((f'g{n}',i) for n,i in enumerate(ROW))]:
  r=B[i];g=wkb.loads(r['geometry']);c=g.centroid;kx=111320*math.cos(math.radians(c.y))
  loc=lambda a:np.column_stack([(a[:,0]-c.x)*kx,-(a[:,1]-c.y)*110540]);ux,uz=(axis(transform(g,loc)) if not k.startswith('g') or k=='gravensteen' else(1,0));ux,uz=round(ux,3),round(uz,3)
  f=lambda a:(lambda m:np.column_stack([m[:,0]*ux+m[:,1]*uz,-m[:,0]*uz+m[:,1]*ux]))(loc(a))
  o=dict(area=round(transform(g,loc).area),lat=round(c.y,6),lon=round(c.x,6),axis=[ux,uz],ring=ring(g,f,.4))
  v=[[round(z['height'],1),z['roof_shape'] or 'flat',z['roof_height'] or 0,ring(wkb.loads(z['geometry']),f,.35)] for z in P if z['building_id']==r['id'] and z['height']]
  if v:o['vol']=v
  if k=='gravensteen':
    w=[(x,wkb.loads(x['geometry'])) for x in I if x['class']=='wall' and x['height']==11.0]
    w=[q for x,q in w if q.distance(c)*90000<60]
    if w:o['wall']=[[round(float(x),1),round(float(y),1)] for x,y in transform(w[0],f).simplify(.4).coords]
  out[k]=o
j=lambda v:json.dumps(v,separators=(',',':'))
with open(S,'w') as h:
  h.write("// Gand : emprises et volumes des monuments dessinés par gand.ts. Fichier produit par tools/gand/monuments.py.\n// Données seules, sans import : lues par landmarks.ts dès le chargement. © contributeurs OpenStreetMap (ODbL), par Overture Maps.\ntype Pt = [number, number];\n")
  h.write("/** Repère de chaque lieu : son centre, puis l'axe u (est, sud). Contours en mètres. vol : hauteur, toit, hauteur du toit (comprise), contour. */\nexport interface Plan { /** surface au sol (m²) */ area: number; lat: number; lon: number; axis: Pt; ring: Pt[]; vol?: [number, string, number, Pt[]][]; wall?: Pt[] }\nexport const PLANS: Record<string, Plan> = {\n")
  for k,o in out.items():h.write(f"  {k}: {j(o)},\n")
  h.write("};\n/** Monuments connus du décor : les bâtiments de la carte centrés au même endroit sont retirés. */\nexport const GAND = Object.entries(PLANS).map(([k, p]) => ({ id: `gand-${k}`, lat: p.lat, lon: p.lon, clear: p.area > 450 ? 26 : 6, any: p.area * 0.75 }));\n")
