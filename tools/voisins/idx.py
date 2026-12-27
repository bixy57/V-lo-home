# lit les pieds de fichiers et garde les groupes de lignes qui touchent la zone
import sys,json,re,urllib.request,concurrent.futures as cf
import pyarrow.parquet as pq
B=(6.58,49.10,7.10,49.38)
R='https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/'
class H: # fichier HTTP lisible par plages
  def __init__(s,k): s.k=k;s.p=0;s.closed=False;s.n=int(urllib.request.urlopen(urllib.request.Request(R+k,method='HEAD'),timeout=30).headers['content-length'])
  def read(s,n=-1):
    if n<0:n=s.n-s.p
    if n==0:return b''
    for a in range(4):
      try:
        b=urllib.request.urlopen(urllib.request.Request(R+s.k,headers={'Range':f'bytes={s.p}-{s.p+n-1}'}),timeout=60).read();break
      except Exception:
        if a==3: raise
    s.p+=len(b);return b
  def seek(s,o,w=0): s.p=o if w==0 else s.p+o if w==1 else s.n+o;return s.p
  def tell(s):return s.p
  def readable(s):return True
  def seekable(s):return True
  def writable(s):return False
  def close(s):s.closed=True
  def flush(s):pass
def keys(t):
  out=[];tok=''
  while 1:
    x=urllib.request.urlopen(R+'?list-type=2&prefix=release/2026-12-16.0/'+t+'/'+('&continuation-token='+urllib.request.quote(tok,safe='') if tok else ''),timeout=30).read().decode()
    out+=re.findall('<Key>([^<]*)',x);m=re.search('<NextContinuationToken>([^<]*)',x)
    if not m:return out
    tok=m[1]
def hit(k):
  f=pq.ParquetFile(H(k),pre_buffer=False);md=f.metadata;r=[]
  c={md.schema.column(i).path:i for i in range(md.num_columns)}
  for g in range(md.num_row_groups):
    rg=md.row_group(g);st=lambda n:rg.column(c['bbox.'+n]).statistics
    if st('xmin').min<B[2] and st('xmax').max>B[0] and st('ymin').min<B[3] and st('ymax').max>B[1]: r.append(g)
  return k,r
if __name__=='__main__':
  t=sys.argv[1]
  with cf.ThreadPoolExecutor(16) as ex: res=[x for x in ex.map(hit,keys(t)) if x[1]]
  json.dump(res,open(''+t.split('=')[-1]+'.idx.json','w'));print(t,[(k[-30:],len(r)) for k,r in res])
