"""Compile dated Newberry county shapes and FJC assignments to browser TopoJSON.
Source: USAboundariesData counties_historical_lores.rda, Newberry AHCB.
Direct legal assignments and inferred successor assignments remain distinguishable.
"""
import sys, json, re, lzma, struct, collections, pathlib, datetime
import numpy as np
from shapely.geometry import Polygon, MultiPolygon
from shapely.ops import unary_union
from shapely import make_valid
from shapely.strtree import STRtree

source, periodsfile, assignmentsfile, outdir = sys.argv[1:]
b=lzma.open(source).read(); pos=7; refs=[]
assert b[:7]==b'RDX2\nX\n'
def i():
 global pos
 x=struct.unpack_from('>i',b,pos)[0];pos+=4;return x
def take(n):
 global pos
 x=b[pos:pos+n];pos+=n;return x
def read():
 f=i();t=f&255;a=bool(f&512);tag=bool(f&1024)
 if t==255:return refs[(f>>8 or i())-1]
 if t in (0,254):return None
 if t==1:
  x=read();refs.append(x);return x
 if t in (2,6,17):
  at=read() if a else None;k=read() if tag else None
  return (k,read(),read())
 if t==9:
  n=i();x=take(n).decode('utf-8','replace') if n>=0 else None
 elif t in (10,13,14):
  n=i();x=np.frombuffer(take(n*(8 if t==14 else 4)),dtype='>f8' if t==14 else '>i4')
 elif t in (16,19,20):
  x=[read() for _ in range(i())]
 elif t==24:x=take(i())
 else:raise ValueError((t,f,pos))
 return (x,read()) if a else x
def attrs(p):
 d={}
 while p:
  k,v,p=p;d[k]=v
 return d
def unpack(x):return x[0] if isinstance(x,tuple) and len(x)==2 else x
i();i();i();root=read();assert pos==len(b)
obj=root[1];names=unpack(attrs(obj[1])['names']);c={n:unpack(x) for n,x in zip(names,obj[0])}
data=json.load(open(periodsfile));periods=data if isinstance(data,list) else data['periods']
raw=json.load(open(assignmentsfile))
out=pathlib.Path(outdir);out.mkdir(parents=True,exist_ok=True)
def norm(s):
 s=re.sub(r'\s*\((?:ext|orig|IC|old|new)\)\s*$', '', s,flags=re.I)
 s=s.lower().replace('saint ','st ').replace('ste. ','ste ')
 return re.sub('[^a-z0-9]','',s)
def num(s):return int(s.replace('-',''))
def date(n):return datetime.date(n//10000,n//100%100,n%100)
def after(n):
 d=date(n)+datetime.timedelta(days=1)
 return d.year*10000+d.month*100+d.day
aliases={'FL':{'dade':'miamidade'},'AL':{'ellmore':'elmore'},'GA':{'spaulding':'spalding'},'MD':{'montgomerymd':'montgomery','princegeorgesmd':'princegeorges'},'VA':{'fairfaxvapart':'fairfax','loudon':'loudoun','matthews':'mathews','tazwell':'tazewell','lunenberg':'lunenburg'},'MI':{'montcalim':'montcalm'},'TX':{'grey':'gray','kimball':'kimble'},'WA':{'chehalis':'graysharbor','clarke':'clark'},'OK':{'pottawotomie':'pottawatomie'}}
def key(s,state): 
 n=norm(s);return aliases.get(state,{}).get(n,n)
def direct(p,r):
 state=p['state']; n=key(r['name'],state); lookup=raw.get(state+':'+p['start'],{})
 if ' NCA' in r['name'] or r['type'] not in ('County','Parish','Independent City','Borough','Census Area'):return 0
 def unique(xs):return xs[0] if len(xs)==1 else 0
 a=[j+1 for j,g in enumerate(p['groups']) if n in {key(x,state) for x in lookup.get(g['label'],[])}]
 if a:return unique(a)
 if state=='LA' and p['start']=='1823-03-03':
  # Historical county-to-parish reconstruction; not a literal parish assignment.
  east={'ascension','assumption','eastbatonrouge','feliciana','eastfeliciana','westfeliciana','westbatonrouge','plaquemines','stbernard','stcharles','sthelena','stjames','stjohnthebaptist','sttammany','terrebonne','washington','jefferson','lafourche','lafourcheinterior','iber ville'.replace(' ',''),'pointecoupee','orleans','concordia'}
  west={'avoyelles','catahoula','lafayette','stlandry','stmartin','stmary','natchitoches','ouachita','rapides'}
  if n in east:return -1
  if n in west:return -2
 a=[j+1 for j,g in enumerate(p['groups']) if n in {key(x,state) for x in g.get('counties',[])} or r['fips'] in g.get('county_ids',[])]
 return unique(a)
def poly(i):
 x=unpack(c['geometry'][i]); polys=[]
 for p in x:
  rings=[]
  for r in p:
   a=unpack(r); pts=a.reshape((len(a)//2,2),order='F').tolist()
   if len(pts)>=4:rings.append(pts)
  if rings:polys.append(rings)
 return polys
def shape(polys):
 try:
  a=MultiPolygon([Polygon(p[0],p[1:]) for p in polys])
  return a if a.is_valid else make_valid(a)
 except Exception:return Polygon()
states=sorted(x for x in set(c['state_abbr']) if x)
metrics={};total=0
for state in states:
 rows=[]
 for k,s in enumerate(c['state_abbr']):
  if s!=state and not(state=='VA' and s=='WV' and int(c['start_n'][k])<18630620) and not(state=='DC' and s=='VA' and c['state_terr'][k]=='District of Columbia'):continue
  if state=='VA' and c['state_terr'][k]=='District of Columbia':continue
  if int(c['end_n'][k])<17890924:continue
  polys=poly(k)
  if not polys:continue
  end=int(c['end_n'][k])
  if state=='VA' and s=='WV':end=min(end,18630619)
  r={'name':c['name'][k],'fips':c['fips'][k],'id':c['id'][k],'s':int(c['start_n'][k]),'e':end,'type':c['cnty_type'][k],'territory':c['state_terr'][k],'a':{}}
  rows.append((r,polys,shape(polys)))
 if not rows:continue
 relevant=sorted([p for p in periods if p['state']==state and p['type']=='county-groups' and p['start']<='2000-12-31'],key=lambda x:x['start'])
 metrics[state]={'versions':len(rows),'periods':len(relevant),'unresolved_start':0,'inferred_start':0,'direct_start':0,'fallback_versions':0,'unresolved_versions':0}
 prior={};prior_end=None
 for p in relevant:
  lo=num(p['start']);hi=num(p['end']) if p.get('end') else 20010101
  candidates=[k for k,(r,_,_) in enumerate(rows) if r['s']<hi and r['e']>=lo]
  directmap={k:direct(p,rows[k][0]) for k in candidates}
  events=sorted({lo}|{max(lo,rows[k][0]['s']) for k in candidates}|{after(rows[k][0]['e']) for k in candidates if rows[k][0]['e']<20001231 and lo<=rows[k][0]['e'] and after(rows[k][0]['e'])<hi})
  labels=[g['label'] for g in p['groups']]
  previous={k:labels.index(v)+1 for k,v in prior.items() if v in labels} if prior_end==p['start'] else {}
  assigned={};seen=set()
  for d in events:
   active=[k for k in candidates if rows[k][0]['s']<=d<=rows[k][0]['e']]
   # Only inherit when one already assigned district accounts for virtually the entire
   # new county geometry. Never infer from modern geography or across a split.
   old=[k for k,v in previous.items() if v and not rows[k][2].is_empty]
   tree=STRtree([rows[k][2] for k in old]) if old else None
   current={}
   for k in active:
    v=directmap[k] or assigned.get(k,0)
    if not v and k not in seen and tree is not None:
     geom=rows[k][2]; areas=collections.defaultdict(float)
     if geom.area>0:
      for q in tree.query(geom):
       j=old[int(q)]
       try:areas[abs(previous[j])]+=geom.intersection(rows[j][2]).area
       except Exception:pass
      if areas:
       winner,size=max(areas.items(),key=lambda t:t[1])
       if size>=.98*geom.area and sum(a for g,a in areas.items() if g!=winner)<=.01*geom.area:v=-winner
    seen.add(k)
    if v:current[k]=v;assigned[k]=v
    if d==lo:metrics[state][('direct_start' if v>0 else 'inferred_start' if v<0 else 'unresolved_start')]+=1
   previous=current
  # Resolve omitted counties, historical non-county areas and water polygons.
  # Preserve direct and strong-inheritance values; every new guess is negative.
  # First consider versions of the same historical county in this legal period,
  # then use overlap with previously/later assigned footprints and contemporary
  # shared boundary length (nearest assigned geometry as last resort).
  fallback={}
  anchors=[k for k in candidates if assigned.get(k,0)]
  # Anchors in the next legal act are corroboration only. Only reuse an identical
  # county if its district label existed during the current legal period.
  nextp=next((z for z in relevant if z['start']==p.get('end')),None)
  for k in [j for j in candidates if not assigned.get(j)]:
   r,_,geom=rows[k];d=max(lo,r['s'])
   contemporaries=[j for j in anchors if rows[j][0]['s']<=d<=rows[j][0]['e']]
   # Strongly prefer a stable historical county's same-period assignment.
   related=[j for j in anchors if rows[j][0]['id']==r['id']]
   def gap(j):
    o=rows[j][0]
    return min(abs((date(d)-date(o['s'])).days),abs((date(d)-date(o['e'])).days))
   if related:
    j=min(related,key=gap);v=abs(assigned[j])
   else:
    # Compare overlapping dated predecessors/successors within this legal period.
    # A county created out of another county often inherits its jurisdiction.
    scores=collections.defaultdict(float)
    if not geom.is_empty and geom.area>0:
     temporal=[j for j in anchors if j not in contemporaries]
     temporal.sort(key=gap)
     for j in temporal:
      delta=gap(j)
      if delta>365*30:break
      other=rows[j][2]
      if not geom.intersects(other):continue
      try: area=geom.intersection(other).area
      except Exception:continue
      if area>0:scores[abs(assigned[j])]+=area/(1+delta/365.25)
    # Boundary adjacency on the date the missing geometry first appears.
    neighbors=collections.defaultdict(float); distances={}
    if not geom.is_empty:
     for j in contemporaries:
      other=rows[j][2]
      if other.is_empty:continue
      val=abs(assigned[j])
      dist=geom.distance(other)
      distances[val]=min(distances.get(val,float('inf')),dist)
      if dist<.00002:
       try:
        shared=geom.boundary.intersection(other.boundary).length
        overlap=geom.intersection(other).area
        neighbors[val]+=shared+overlap*10
       except Exception:pass
    # An adjacent FJC act explicitly naming this county in a court that
    # already existed is useful when the contemporary geography agrees.
    later=0
    if nextp:
     nv=direct(nextp,r)
     if nv:
      label=nextp['groups'][abs(nv)-1]['label']
      if label in labels:later=labels.index(label)+1
    if scores and max(scores.values())>geom.area*.1:
     v=max(scores,key=scores.get)
    elif later and (not neighbors or neighbors.get(later,0)>0):
     v=later
    elif neighbors and max(neighbors.values())>0:
     v=max(neighbors,key=neighbors.get)
    elif distances:
     v=min(distances,key=distances.get)
    elif later:
     v=later
    elif anchors:
     j=min(anchors,key=lambda j: geom.distance(rows[j][2]) if not geom.is_empty and not rows[j][2].is_empty else 1e9)
     v=abs(assigned[j])
    else:
     v=0
   if v:
    fallback[k]=-v
  for k,v in fallback.items():
   assigned[k]=v
   metrics[state]['fallback_versions']+=1
   if rows[k][0]['s']<=lo<=rows[k][0]['e']:
    metrics[state]['unresolved_start']-=1
    metrics[state]['inferred_start']+=1
  metrics[state]['unresolved_versions']+=sum(k not in assigned for k in candidates)
  prior={k:labels[abs(assigned[k])-1] for k in candidates if k in assigned and rows[k][0]['s']<=min(int((date(hi)-datetime.timedelta(days=1)).strftime("%Y%m%d")),20001231)<=rows[k][0]['e']};prior_end=p.get('end')
  # Keep the original end-of-period predecessor snapshot logic for all mapped
  # versions, supplemented by newly assigned versions that end with the period.
  prior.update({k:labels[abs(v)-1] for k,v in previous.items()})
  for k,v in assigned.items():rows[k][0]['a'][p['start']]=v
 # Segment-based shared arcs; equal historical edges dissolve at display time.
 # Quantize to 1e-5 degrees (well below the source's simplification resolution).
 arcs=[];arcmap={}
 def edge(a,b):
  k=(a,b) if a<b else (b,a)
  j=arcmap.get(k)
  if j is None:
   j=len(arcs);arcmap[k]=j;u,v=k;arcs.append([list(u),[v[0]-u[0],v[1]-u[1]]])
  return j if a<b else ~j
 geoms=[]
 for r,polys,_ in rows:
  ap=[]
  for p in polys:
   rings=[]
   for ring in p:
    pts=[(round(x*100000),round(y*100000)) for x,y in ring]
    pts=[x for j,x in enumerate(pts) if j==0 or x!=pts[j-1]]
    if pts[0]!=pts[-1]:pts.append(pts[0])
    if len(pts)>=4:rings.append([edge(a,b) for a,b in zip(pts,pts[1:]) if a!=b])
   if rings:ap.append(rings)
  if ap:geoms.append({'type':'MultiPolygon','arcs':ap,'properties':r})
 topo={'type':'Topology','transform':{'scale':[.00001,.00001],'translate':[0,0]},'objects':{'counties':{'type':'GeometryCollection','geometries':geoms}},'arcs':arcs}
 (out/(state+'.json')).write_text(json.dumps(topo,separators=(',',':')))
 total+=len(geoms)
 print(state, metrics[state], len(arcs), flush=True)
(out/'manifest.json').write_text(json.dumps({'source':'Newberry Atlas of Historical County Boundaries via USAboundariesData; FJC district organization tables','through':'2000-12-31','total_versions':total,'states':metrics},indent=2))
