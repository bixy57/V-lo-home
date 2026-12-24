import sys,json,glob,re,concurrent.futures as cf,pickle,time
import pyarrow.parquet as pq,pyarrow as pa,pyarrow.compute as pc
from idx import H
R={}
for f in glob.glob('../../public/routes/*.gpx'):
  p=[(float(b),float(a)) for a,b in re.findall(r'lat="([\d.]+)" lon="([\d.]+)"',open(f).read())];R[f.split('/')[-1][:-4]]=p
# boîtes de ~1 km le long des tracés, fusionnées sur une grille
G=.004;cells=set()
for p in R.values():
  for (x,y),(x2,y2) in zip(p,p[1:]):
    n=max(1,int(max(abs(x2-x),abs(y2-y))/G*2)+1)
    for i in range(n):
      cx=int((x+(x2-x)*i/n)/G);cy=int((y+(y2-y)*i/n)/G)
      for a in(-1,0,1):
        for b in(-1,0,1):cells.add((cx+a)*100000+cy+b)
cells=pa.array(sorted(cells))
t=sys.argv[1];drop={'theme','type','version'}
def one(a):
  k,g=a
  f=pq.ParquetFile(H(k),pre_buffer=False);rg=f.metadata.row_group(g)
  c={f.metadata.schema.column(i).path:i for i in range(f.metadata.num_columns)}
  st=lambda n:rg.column(c['bbox.'+n]).statistics
  x0,x1,y0,y1=st('xmin').min,st('xmax').max,st('ymin').min,st('ymax').max
  if not any(x0-G<=(q//100000)*G<=x1+G and y0-G<=(q%100000)*G<=y1+G for q in CL):return None
  names=[n for n in f.schema_arrow.names if n not in drop]
  T=f.read_row_group(g,columns=names)
  b=T['bbox'].combine_chunks()
  q=pc.add(pc.multiply(pc.floor(pc.divide(pc.divide(pc.add(pc.struct_field(b,'xmin'),pc.struct_field(b,'xmax')),2.0),G)).cast('int64'),100000),pc.floor(pc.divide(pc.divide(pc.add(pc.struct_field(b,'ymin'),pc.struct_field(b,'ymax')),2.0),G)).cast('int64'))
  m=pc.is_in(q,value_set=cells)
  if t in('land_use','land','water','segment'): # grands objets : on garde ce qui chevauche la zone
    big=pc.greater(pc.subtract(pc.struct_field(b,'xmax'),pc.struct_field(b,'xmin')),G)
    m=pc.or_(m,big)
  return T.filter(m).to_pylist()
CL=cells.to_pylist()
if __name__=='__main__':
  s=time.time();job=[(k,g) for k,gs in json.load(open(t+'.idx.json')) for g in gs]
  with cf.ProcessPoolExecutor(4) as ex: res=[r for x in ex.map(one,job) if x for r in x]
  for r in res:r.pop('sources',None)
  pickle.dump(res,open(t+'.pkl','wb'));print(t,len(job),len(res),round(time.time()-s))
