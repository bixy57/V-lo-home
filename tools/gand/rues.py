# Rues de Gand livrées avec l'appli : public/real/gand-<n>.json, sur la base de tools/vraies-rues/emit.py.
# La carte n'a ni couleurs ni hauteurs pour la plupart des maisons : brique, enduit clair et trois niveaux au centre, d'après le quartier.
# À lancer dans le dossier des .pkl, avec tools/vraies-rues dans PYTHONPATH.
import sys,glob,os
from multiprocessing import Pool
from shapely.geometry import Polygon
import emit
ROOT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../public/');emit.D=ROOT
# vieille ville au sol pavé, entre la Coupure, le Rabot, la Portus Ganda et l'abbaye Saint-Pierre
CITY=Polygon([(3.7175,51.0465),(3.7145,51.0520),(3.7140,51.0560),(3.7165,51.0605),(3.7240,51.0622),(3.7315,51.0600),(3.7335,51.0560),(3.7340,51.0515),(3.7310,51.0480),(3.7290,51.0425),(3.7250,51.0415),(3.7220,51.0445)])
BRICK=['#9c6b5b','#8d5f50','#a5796a','#805347','#a08072'];PALE=['#efe9dc','#e6dcc4','#f3efe6','#dcd6c8','#e8d9b4','#d9dcd8'];SLATE=['#4d5157','#5a5f66','#565b60'];TILE=['#7d5549','#8a6153','#6d4b42']
def plus(q,r,e,P):
  from shapely.geometry import Point
  c=q.centroid;s=int(abs(c.x*7.3+c.y*3.1));k=e[0]
  old=emit.transform(P,CITY).contains(c)
  if k in('d','r','c','i','f'):return e
  a=q.area
  if k==0 and a<30:return e
  if k==0:e[0]=k='h' if a<(420 if old else 260) else 'a' if old or a<900 else 0
  if k==0:return e
  if not e[1] and k in('h','a'):e[1]=(100+s%3*12 if old else 78+s%2*10) if a>45 else 55
  if not e[4]:e[4]=(PALE if s%10<(6 if old else 3) else BRICK)[s//10%5]
  if not e[3]:e[3]=(SLATE if s%7<3 else TILE)[s//7%3]
  if old and k in('h','a'):return e+[-1,0,3]
  return e
def go(f):return emit.go(f,plus=plus,city=CITY)
if __name__=='__main__':
  with Pool(4) as p:
    for r in p.map(go,sorted(sys.argv[1:] or glob.glob(ROOT+'routes/gand-*.gpx')),chunksize=1):print(*r)
