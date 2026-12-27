import sys,json,pickle,time,concurrent.futures as cf
import pyarrow.parquet as pq,pyarrow.compute as pc
from idx import H,B
t=sys.argv[1]
KEEP={'building':['height','num_floors','roof_shape','roof_color','facade_color','is_underground'],'segment':['road_flags','rail_flags','level_rules'],'infrastructure':['source_tags'],'land':['elevation','source_tags'],'place':['basic_category','taxonomy','confidence','operating_status'],'division_area':['country','region']}.get(t,[])
def one(a):
  k,g=a
  f=pq.ParquetFile(H(k),pre_buffer=False);names=[n for n in f.schema_arrow.names if n in {'id','geometry','bbox','class','subtype','names',*KEEP}]
  T=f.read_row_group(g,columns=names);b=T['bbox'].combine_chunks();q=lambda n:pc.struct_field(b,n)
  m=pc.and_(pc.and_(pc.less(q('xmin'),B[2]),pc.greater(q('xmax'),B[0])),pc.and_(pc.less(q('ymin'),B[3]),pc.greater(q('ymax'),B[1])))
  return T.filter(m).to_pylist()
if __name__=='__main__':
  s=time.time();job=[(k,g) for k,gs in json.load(open(t+'.idx.json')) for g in gs]
  with cf.ThreadPoolExecutor(6) as ex:res=[r for x in ex.map(one,job) for r in x]
  if t=='division_area':res=[r for r in res if r['subtype'] in('country','region','county','locality')]
  pickle.dump(res,open(t+'.pkl','wb'));print(t,len(job),len(res),round(time.time()-s),flush=True)
