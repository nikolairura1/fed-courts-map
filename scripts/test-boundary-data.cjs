#!/usr/bin/env node
/* Audit every published historical judicial geography period. */
const fs=require("node:fs"),assert=require("node:assert/strict");
const periods=JSON.parse(fs.readFileSync("historical-boundary-periods.json")).periods;
const lookup=JSON.parse(fs.readFileSync("historical-county-names.json")).names;
const us=JSON.parse(fs.readFileSync("us.json"));
const judges=JSON.parse(fs.readFileSync("historical-judges.json")).records;
const courts=new Set(judges.filter(j=>j.court_type==="U.S. District Court").map(j=>j.court));
const states=new Map();
const auditedStates=new Set(periods.filter(p=>p.type==="county-groups").map(p=>p.state));
for(const g of us.objects.counties.geometries){
  const state=g.properties?.state;
  if(!state||!auditedStates.has(state))continue;
  const id=String(g.id).padStart(5,"0"),county=lookup[id];
  assert(county,"No topology county name for "+id);
  if(!states.has(state))states.set(state,new Set());
  states.get(state).add(county);
}
for(const p of periods){
  assert(/^\d{4}-\d{2}-\d{2}$/.test(p.start),"Invalid start "+p.state);
  if(p.end)assert(p.start<p.end,"Invalid range "+p.state);
  assert(p.source?.startsWith("https://www.fjc.gov/"),"Missing FJC provenance "+p.state);
  if(p.type==="county-groups"){
    const expected=states.get(p.state),seen=new Set();
    assert(expected?.size,"No county topology for "+p.state);
    assert(p.groups?.length>1,"Insufficient district groups "+p.state);
    for(const g of p.groups){
      assert(courts.has("U.S. District Court for the "+g.label),"Unknown court "+g.label);
      assert(g.counties?.length,"Empty court "+g.label);
      for(const county of g.counties){
        assert(expected.has(county),"Unknown county "+p.state+" "+county);
        assert(!seen.has(county),"Duplicate county "+p.state+" "+county);
        seen.add(county);
      }
    }
    for(const county of expected)
      assert(seen.has(county),"Unassigned county "+p.state+" "+p.start+" "+county);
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
console.log("PASS: "+periods.length+" legal-history periods across "+new Set(periods.map(x=>x.state)).size+
  " states; full disjoint county partitions and verified FJC court names.");
