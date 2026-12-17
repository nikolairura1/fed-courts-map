#!/usr/bin/env node
/* Audit every published historical judicial geography period. */
const fs=require("node:fs"),assert=require("node:assert/strict");
const periods=JSON.parse(fs.readFileSync("historical-boundary-periods.json")).periods;
const lookup=JSON.parse(fs.readFileSync("historical-county-names.json")).names;
const us=JSON.parse(fs.readFileSync("us.json"));
const judges=JSON.parse(fs.readFileSync("historical-judges.json")).records;
const courts=new Set(judges.filter(j=>j.court_type==="U.S. District Court").map(j=>j.court));
const states=new Map(),stateIds=new Map();
const auditedStates=new Set(periods.filter(p=>p.type==="county-groups").map(p=>p.state));
for(const g of us.objects.counties.geometries){
  const state=g.properties?.state;
  if(!state||!auditedStates.has(state))continue;
  const id=String(g.id).padStart(5,"0"),county=lookup[id];
  assert(county,"No topology county name for "+id);
  if(!states.has(state))states.set(state,new Set());
  states.get(state).add(county);
  if(!stateIds.has(state))stateIds.set(state,new Set());
  stateIds.get(state).add(id);
}
for(const p of periods){
  assert(/^\d{4}-\d{2}-\d{2}$/.test(p.start),"Invalid start "+p.state);
  if(p.end)assert(p.start<p.end,"Invalid range "+p.state);
  assert(p.source?.startsWith("https://www.fjc.gov/"),"Missing FJC provenance "+p.state);
  if(p.atlas_only){
    assert(fs.existsSync("historical-county-atlas/"+p.state+".json"),"Atlas-only period missing its source geometry");
    if(p.type==="county-groups")assert(p.groups?.length>1,"Missing atlas-only groups");
    continue;
  }
  if(p.type==="county-groups"){
    const byId=p.groups.every(g=>Array.isArray(g.county_ids));
    assert(byId||p.groups.every(g=>!g.county_ids),"Mixed county keys "+p.state);
    const expected=(byId?stateIds:states).get(p.state),seen=new Set();
    assert(expected?.size,"No county topology for "+p.state);
    assert(p.groups?.length>1,"Insufficient district groups "+p.state);
    for(const g of p.groups){
      assert(courts.has("U.S. District Court for the "+(g.roster_court||g.label)),"Unknown court "+g.label);
      const keys=byId?g.county_ids:g.counties;
      assert(keys?.length,"Empty court "+g.label);
      for(const county of keys){
        assert(expected.has(county),"Unknown county "+p.state+" "+county);
        assert(!seen.has(county),"Duplicate county "+p.state+" "+county);
        seen.add(county);
      }
    }
    if(!p.partial){
      for(const county of expected)
        assert(seen.has(county),"Unassigned county "+p.state+" "+p.start+" "+county);
    }else{
      assert(seen.size<expected.size,"Unnecessary partial designation "+p.state+" "+p.start);
      assert(p.note,"Missing partial coverage note "+p.state);
    }
  }else if(p.type==="statewide"){
    assert(courts.has("U.S. District Court for the "+p.label),"Unknown statewide court "+p.label);
  }else if(p.type==="latitude-split"){
    assert(Number.isFinite(p.latitude),"Missing legal latitude "+p.state);
    for(const title of p.labels)
      assert(courts.has("U.S. District Court for the "+title),"Unknown latitude-split court "+title);
  }
}
for(let i=0;i<periods.length;i++)for(let j=i+1;j<periods.length;j++){
  const a=periods[i],b=periods[j];
  if(a.state!==b.state)continue;
  assert(!(a.start<(b.end||"9999-12-31")&&b.start<(a.end||"9999-12-31")),
    "Overlapping periods "+a.state+" "+a.start+" "+b.start);
}
// Historical atlas layer: each source-backed group must exist at its effective date.
const atlasManifest=JSON.parse(fs.readFileSync("historical-county-atlas/manifest.json"));
assert.equal(Object.keys(atlasManifest.states).length,51);
assert(atlasManifest.total_versions>16000);
const historicalAtlases=new Map();
for(const [state,meta] of Object.entries(atlasManifest.states)){
  const atlas=JSON.parse(fs.readFileSync("historical-county-atlas/"+state+".json"));
  const geoms=atlas.objects.counties.geometries;
  assert.equal(geoms.length,meta.versions);
  for(const g of geoms){
    assert(g.properties.s<=g.properties.e,"Invalid county date "+state);
    assert(g.arcs.flat(2).every(i=>Number.isInteger(i)&&(i<0?~i:i)<atlas.arcs.length),"Invalid county arc "+state);
  }
  historicalAtlases.set(state,geoms);
}
for(const p of periods.filter(p=>p.type==="county-groups"&&p.start<="2000-12-31")){
  const d=Number(p.start.replace(/-/g,""));
  const active=historicalAtlases.get(p.state).filter(g=>g.properties.s<=d&&d<=g.properties.e);
  const assignments=active.map(g=>Math.abs(g.properties.a[p.start]||0));
  const end=p.end?Number(p.end.replace(/-/g,'')):20010101;
  for(const g of historicalAtlases.get(p.state).filter(g=>g.properties.s<end&&g.properties.e>=d)){
    const value=Math.abs(g.properties.a[p.start]||0);
    assert(value>=1&&value<=p.groups.length,'Unassigned historic county version '+p.state+' '+p.start+' '+g.properties.name);
  }
  for(let i=1;i<=p.groups.length;i++)assert(assignments.includes(i),"Missing period atlas court "+p.state+" "+p.start+" "+p.groups[i-1].label);
}
assert(Object.values(atlasManifest.states).every(s=>s.unresolved_start===0&&s.unresolved_versions===0),'Atlas still has unresolved county assignments');
console.log("PASS: all 51 county atlas files and each pre-2001 statutory court verified.");
console.log("PASS: "+periods.length+" legal-history periods across "+new Set(periods.map(x=>x.state)).size+
  " states; disjoint county assignments, explicitly partial coverage, and verified FJC court names.");
