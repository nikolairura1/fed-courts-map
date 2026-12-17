#!/usr/bin/env node
// Integration smoke test: real FJC history/topology, mocked Leaflet display, browser DOM.
const fs=require("node:fs");
const path=require("node:path");
const assert=require("node:assert/strict");
const {JSDOM}=require("jsdom");
const topojson=require("topojson-client");

const html=fs.readFileSync("index.html","utf8");
const dom=new JSDOM(html,{url:"https://example.org/fed-courts-map/",runScripts:"outside-only"});
const {window}=dom;
const containers=[];
const geometryLayers=[];
const errors=[];
const originalError=console.error;
window.console={...console,error:(...args)=>{errors.push(args.join(" "));originalError(...args);}};
function makeShape(feature,opts){
  const handlers={};
  const shape={
    feature,handlers,popup:null,style:opts.style?.(feature),
    on:(event,cb)=>{handlers[event]=cb;return shape;},
    once:(event,cb)=>{handlers[event]=cb;return shape;},
    bindTooltip:()=>shape,
    bindPopup:(html)=>{shape.popup=html;return shape;},
    openPopup:()=>shape,
    setStyle:style=>{shape.style={...shape.style,...style};return shape;},
    bringToFront:()=>shape
  };
  opts?.onEachFeature?.(feature,shape);
  return shape;
}
window.L={
  map:()=>{const result={setView:()=>result,invalidateSize:()=>result};containers.push(result);return result;},
  geoJSON:(data,opts)=>{
    const l={
      features:[],
      eachLayer(cb){this.features.forEach(cb);return this;},
      clearLayers(){this.features=[];return this;},
      addData(g){
        const list=g.type==="FeatureCollection"?g.features:g.type==="Feature"?[g]:[];
        this.features.push(...list.map(f=>makeShape(f,opts)));
        return this;
      },
      addTo:()=>l
    };
    if(data)l.addData(data);
    geometryLayers.push(l);
    return l;
  },
  tileLayer:()=>({addTo() {return this;}})
};
window.topojson=topojson;
window.fetch=async url=>{
  const rel=String(url).split("?")[0];
  const f=path.resolve(process.cwd(),rel);
  if(!f.startsWith(process.cwd()+path.sep))return {ok:false,status:404};
  if(!fs.existsSync(f))return {ok:false,status:404};
  return {ok:true,json:async()=>JSON.parse(fs.readFileSync(f,"utf8"))};
};

window.eval(fs.readFileSync("court-colors.js","utf8"));
let rosterPopup=null;
window.fjcShowHistoricalRoster=payload=>{rosterPopup=payload;};
window.eval(fs.readFileSync("historical.js","utf8"));
window.eval(fs.readFileSync("historical-geography.js","utf8"));
const sleep=t=>new Promise(resolve=>setTimeout(resolve,t));
(async()=>{
  await sleep(50); // Let jsdom fire DOMContentLoaded and install listeners.
  await sleep(500);
  const dateInput=window.document.getElementById("historyDate");
  assert.equal(dateInput.value,dateInput.max,"Map should default to present");
  assert.equal(window.document.getElementById("districtMap").style.display,"block");
  assert.equal(window.document.getElementById("historicalContent").hidden,true);
  assert.equal(window.document.getElementById("schoolInput").disabled,false);
  assert.equal(window.document.getElementById("historyDiagnostics").hidden,true,"Duplicate historical diagnostics and roster must be hidden");
  assert.equal(window.document.getElementById("historyTab"),null,"Separate history tab should be removed");
  const layer=geometryLayers.at(-1);
  assert(layer,"No map layer created");
  const setDate=async d=>{
    const input=window.document.getElementById("historyDate");
    input.value=d;
    input.dispatchEvent(new window.Event("input",{bubbles:true}));
    await sleep(250);
  };
  function names(){return layer.features.map(v=>v.feature.properties.name);}
  await setDate("1866-05-01");
  assert.equal(window.document.getElementById("districtMap").style.display,"none");
  assert.equal(window.document.getElementById("historicalContent").hidden,false);
  assert.equal(window.document.getElementById("schoolInput").disabled,false);
  assert.equal(new URL(window.location.href).searchParams.get("view"),"history");
  assert.equal(new URL(window.location.href).searchParams.get("date"),"1866-05-01");
  assert(names().includes("Northern District of California"));
  assert(names().includes("Southern District of California"));
  await setDate("1867-01-01");
  assert(names().includes("District of California"));
  assert(!names().includes("Northern District of California"));
  await setDate("1887-01-01");
  assert(names().includes("Northern District of California"));
  assert(names().includes("Southern District of California"));
  await setDate("1901-01-01");
  assert(names().includes("Northern District of California"));
  await setDate("1967-01-01");
  assert(names().includes("Central District of California"));
  assert(names().includes("Eastern District of California"));
  await setDate("1789-10-01");
  assert(names().includes("District of Delaware"),"Founding federal districts missing");
  assert(layer.features.some(f=>f.feature.properties.name==="District of Delaware"&&f.feature.properties.historical_outline),"Historical state atlas not used for statewide district");
  assert(layer.features.some(f=>f.feature.properties.quality==="territorial-context"),"Historic territorial context missing");
  assert(names().includes("District of Maine"),"Early district of Maine should appear before Maine statehood");
  assert(!names().includes("District of Alaska"),"Pre-statehood Alaska shouldn't appear");
  await setDate("1790-01-01");
  assert(!names().some(n=>n.includes("Alaska")),"Alaska shouldn't appear before statehood");
  await setDate("1915-01-01");
  assert(names().includes("Middle District of Alabama"));
  assert(names().includes("Northern District of Alabama"));
  assert(names().includes("Southern District of Alabama"));
  await setDate("1950-01-01");
  assert(names().includes("Eastern District of Washington"));
  assert(names().includes("Western District of Washington"));
  await setDate("1965-01-01");
  assert(names().includes("Eastern District of Louisiana"));
  assert(names().includes("Western District of Louisiana"));
  assert(!names().includes("Middle District of Louisiana"));
  await setDate("1975-01-01");
  assert(names().includes("Eastern District of Louisiana"));
  assert(names().includes("Middle District of Louisiana"));
  assert(names().includes("Western District of Louisiana"));
  const la=layer.features.find(f=>f.feature.properties.name==="Western District of Louisiana");
  assert(la?.handlers.click,"Louisiana historical district isn't clickable");
  la.handlers.click();
  assert.equal(la.popup,null,"Selection should use the shared roster modal, not a Leaflet popup");
  assert.equal(rosterPopup?.title,"Western District of Louisiana");
  assert(rosterPopup.records.length>0,"Historical roster popup has no service records");
  assert.equal(la.style.fillColor,window.fjcCourtColors.district({jdcode:36}),"Historical district differs from modern district color");
  assert.equal(la.style.weight,3.5,"Selected district should have highlighted boundaries");
  assert(window.document.getElementById("historyBoundaryDetails").textContent.includes("FJC legislative source"),"Boundary notes missing below map");
  const other=layer.features.find(f=>f.feature.properties.name==="Eastern District of Louisiana");
  other.handlers.click();
  assert.notEqual(la.style.weight,3.5,"Former district highlight was not reset");
  assert.equal(other.style.weight,3.5,"New district not highlighted");
  la.handlers.click();
  const selectedPanel=window.document.getElementById("historyCourtSelection");
  const historyResults=window.document.getElementById("historyResults");
  const historyStatus=window.document.getElementById("historyStatus");
  assert.equal(selectedPanel.hidden,false,"Map click failed to activate historical court selection");
  assert(historyStatus.textContent.includes("Western District of Louisiana"),
    "Map click didn't update historical roster heading");
  assert(historyResults.textContent.includes("Western District of Louisiana") ||
         historyResults.innerHTML.includes("Western District of Louisiana"),
    "Historical court roster didn't reflect clicked district");
  const beforeFiltered=historyStatus.textContent;
  window.document.getElementById("historyClearCourt").click();
  assert.equal(selectedPanel.hidden,true,"Clear court button did not clear map selection");
  assert.notEqual(la.style.weight,3.5,"Clear court did not reset boundary highlight");
  assert.notEqual(historyStatus.textContent,beforeFiltered,"Clearing map selection didn't restore full roster");
  la.handlers.click();
  assert.equal(selectedPanel.hidden,false);

  await setDate("1920-01-01");
  assert.equal(selectedPanel.hidden,true,"Historical court selection persisted after date changed");
  for (const court of ["Eastern District of Illinois","Northern District of Illinois",
                       "Southern District of Illinois","Northern District of Mississippi",
                       "Southern District of Mississippi","Eastern District of Wisconsin",
                       "Western District of Wisconsin"]) {
    assert(names().includes(court),"Missing historical district: "+court);
  }
  await setDate("1980-01-01");
  assert(names().includes("Central District of Illinois"));
  assert(!names().includes("Eastern District of Illinois"));
  for (const court of ["Northern District of Mississippi","Southern District of Mississippi",
                       "Eastern District of Wisconsin","Western District of Wisconsin"]) {
    assert(names().includes(court),"Missing modernized historical district: "+court);
  }
  await setDate("1900-01-01");
  assert(names().includes("Eastern District of Arkansas"));
  assert(names().includes("Western District of Arkansas"));
  await setDate("1930-01-01");
  assert(names().includes("Eastern District of Arkansas"));
  assert(names().includes("Western District of Arkansas"));
  await setDate("1950-01-01");
  assert(names().includes("Eastern District of Tennessee"));
  assert(names().includes("Middle District of Tennessee"));
  assert(names().includes("Western District of Tennessee"));
  await setDate("1962-08-06");
  const prev=window.document.getElementById("historyPrevChange");
  const next=window.document.getElementById("historyNextChange");
  assert(prev && next,"Missing boundary-date navigation");
  const before=window.document.getElementById("historyDate").value;
  next.click();
  await sleep(250);
  assert(window.document.getElementById("historyDate").value>before,
     "Next boundary change did not advance date");
  prev.click();
  await sleep(250);
  assert.equal(window.document.getElementById("historyDate").value,before,
     "Previous boundary change did not return to prior date");
  await setDate("2020-01-01");
  for(const court of ["District of Arizona","District of Connecticut",
     "District of Nebraska","District of Vermont","District of Oregon"])
    assert(names().includes(court),"Missing single-district state: "+court);
  await setDate("1840-01-01");
  assert(names().includes("District of Ohio"),"Pre-1855 statewide Ohio not rendered");
  assert(names().includes("District of Michigan"),"Michigan before 1863 split not rendered");
  assert(names().includes("District of Indiana"),"Indiana before 1928 split not rendered");
  await setDate("1870-01-01");
  assert(names().includes("Northern District of Ohio"),"Ohio 1855 split not rendered");
  assert(names().includes("Southern District of Ohio"),"Ohio 1855 southern court not rendered");
  await setDate("1902-01-01");
  assert(names().includes("Northern District of West Virginia"),"WV 1901 split not rendered");
  assert(names().includes("Southern District of West Virginia"),"WV 1901 southern court not rendered");
  await setDate("1930-01-01");
  assert(names().includes("Northern District of Indiana"),"Indiana 1928 split not rendered");
  assert(names().includes("Southern District of Indiana"),"Indiana 1928 southern court not rendered");
  await setDate("1955-01-01");
  assert(names().includes("Eastern District of Michigan"),"Michigan 1954 assignment not rendered");
  assert(names().includes("Western District of Michigan"),"Michigan 1954 western court not rendered");
  await setDate("1984-01-01");
  assert(names().includes("Northern District of West Virginia"),"WV 1983 transfer not rendered");
  assert(names().includes("Southern District of West Virginia"),"WV 1983 southern court not rendered");
  await setDate("1881-01-01");
  assert(names().includes("District of Iowa"),"Iowa statewide court missing");
  await setDate("1883-01-01");
  assert(names().includes("Northern District of Iowa") && names().includes("Southern District of Iowa"));
  await setDate("1900-01-01");
  assert(names().includes("District of Kentucky"));
  await setDate("1902-01-01");
  assert(names().includes("Eastern District of Kentucky") && names().includes("Western District of Kentucky"));
  assert(names().includes("Middle District of Pennsylvania"));
  await setDate("1924-01-01");
  assert(names().includes("Eastern District of Oklahoma") && names().includes("Western District of Oklahoma"));
  assert(!names().includes("Northern District of Oklahoma"));
  await setDate("1908-01-01");
  assert(layer.features.find(f=>f.feature.properties.name==="Eastern District of Oklahoma")?.feature.properties.historical_outline,"1907 Oklahoma territorial district split not used");
  await setDate("1927-01-01");
  assert(names().includes("Northern District of Oklahoma"));
  assert(names().includes("Middle District of Georgia"));
  await setDate("1962-10-27");
  assert(!names().includes("Middle District of Florida"),"Florida split appeared before statutory effective date");
  await setDate("1962-10-28");
  assert(names().includes("Middle District of Florida"),"Florida split missing on statutory effective date");
  const fl=layer.features.find(f=>f.feature.properties.name==="Middle District of Florida");
  assert(fl?.handlers.click,"Newly reconstructed Florida district is not clickable");
  fl.handlers.click();
  assert(historyStatus.textContent.includes("Middle District of Florida"),"New Florida court click did not filter roster");
  await setDate("1989-02-17");
  assert(names().includes("Middle District of Florida") && names().includes("Southern District of Florida"));
  await setDate("1801-05-01");
  assert(names().includes("Eastern District of New Jersey") && names().includes("Western District of New Jersey"),"New Jersey 1801 split not rendered");
  assert(layer.features.some(f=>f.feature.properties.name==="Eastern District of New Jersey" && f.feature.properties.historical_counties),"New Jersey must use dated historical counties");
  assert(!names().includes("New Jersey — unresolved county boundaries"),"Historical atlas should resolve New Jersey’s extinct-county crosswalk");
  assert(names().includes("District of Potomac") && names().includes("District of Norfolk"),"1801 Potomac/Virginia reorganization missing");
  assert(layer.features.filter(f=>f.feature.properties.name==="District of Potomac").length>=3,"Potomac must include Maryland, Virginia and DC");
  await setDate("1803-01-01");
  assert(names().includes("District of New Jersey"));
  await setDate("1795-01-01");
  const edenton=layer.features.find(f=>f.feature.properties.name==="Edenton District of North Carolina");
  assert(edenton?.handlers.click,"Early combined FJC district not clickable");
  edenton.handlers.click();
  assert(historyStatus.textContent.includes("Edenton District of North Carolina"),"Early court did not filter shared roster");
  assert(historyResults.textContent.includes("Sitgreaves"),"Combined FJC appointment not matched");
  await setDate("1900-01-01");
  for(const title of ["Eastern District of Missouri","Western District of Missouri","Northern District of Texas","Western District of Texas","Eastern District of Pennsylvania","Northern District of Georgia"])
    assert(names().includes(title),"Missing expanded historical court "+title);
  await setDate("1935-01-01");
  for(const title of ["Eastern District of Virginia","Western District of Virginia","Eastern District of South Carolina","Western District of South Carolina","Middle District of North Carolina","Southern District of Texas"])
    assert(names().includes(title),"Missing expanded historical court "+title);
  await setDate("1966-01-01");
  assert(names().includes("District of South Carolina")&&!names().includes("Eastern District of South Carolina"));
  await setDate("2026-01-01");
  assert(names().includes("Southern District of California"));
  // Each geographic feature must have clickable boundary selection.
  const ca=layer.features.find(f=>f.feature.properties.name==="Northern District of California");
  assert(ca?.handlers.click,"CA district not clickable");
  ca.handlers.click();
  assert.equal(ca.popup,null,"CA selection should use shared roster modal");
  assert.equal(rosterPopup.title,"Northern District of California");
  assert.equal(ca.style.weight,3.5,"CA selection outline not highlighted");
  for(const year of ["1825-01-01","1839-01-01","1845-01-01","1855-01-01","1861-01-01","1890-01-01"]){
    await setDate(year);
    assert(!names().some(n=>n.includes("unresolved county boundaries")),"Unassigned county gap on "+year);
  }
  await setDate("1863-01-01");assert.equal(window.document.getElementById("historyWarNote").hidden,false,"Missing Civil War operational context");
  await setDate("1870-01-01");assert.equal(window.document.getElementById("historyWarNote").hidden,true);
  const circuitSelect=window.document.getElementById("historyLayer");
  window.document.getElementById("circuitTab").click();
  assert.equal(circuitSelect.value,"circuits");
  assert.equal(dateInput.value,"1870-01-01","Switching tabs must preserve date");
  const circuitOf=state=>layer.features.find(f=>f.feature.properties.state===state&&f.feature.properties.circuit)?.feature.properties.circuit;
  await setDate("1981-09-30");
  assert.equal(circuitOf("AL"),"Fifth Circuit");
  await setDate("1981-10-01");
  assert.equal(circuitOf("AL"),"Eleventh Circuit");
  assert.equal(circuitOf("TX"),"Fifth Circuit");
  assert.equal(new URL(window.location.href).searchParams.get("layer"),"circuits");
  const fifth=layer.features.find(f=>f.feature.properties.circuit==="Fifth Circuit");
  assert(fifth?.handlers.click,"Circuit not clickable");fifth.handlers.click();
  assert(historyStatus.textContent.includes("Fifth Circuit"),"Circuit did not select roster");
  assert.equal(rosterPopup.title,"Fifth Circuit");
  assert.equal(fifth.style.fillColor,window.fjcCourtColors.circuit(5),"Historical circuit color differs from present");
  assert(layer.features.filter(f=>f.feature.properties.circuit==="Fifth Circuit").every(f=>f.style.weight===3.5),"Whole circuit should be highlighted");
  assert(layer.features.filter(f=>f.feature.properties.circuit==="Eleventh Circuit").every(f=>f.style.weight!==3.5),"Unselected circuit should not be highlighted");
  assert(historyResults.textContent.includes("Fifth Circuit"),"Circuit roster missing");
  await setDate("1929-02-27");assert.equal(circuitOf("CO"),"Eighth Circuit");
  await setDate("1929-02-28");assert.equal(circuitOf("CO"),"Tenth Circuit");
  await setDate("1855-01-01");assert(names().includes("Western District of Arkansas — not in a circuit"),"District-level circuit exclusion missing");
  const excluded=layer.features.find(f=>f.feature.properties.name==="Western District of Arkansas — not in a circuit");
  assert(excluded?.handlers.click,"Circuit exclusion must be clickable");excluded.handlers.click();assert(window.document.getElementById("historyBoundaryDetails").textContent.includes("not a missing boundary"),"Circuit exclusion explanation missing");assert(historyStatus.textContent.includes("Western District of Arkansas"),"Circuit exclusion did not select district roster");
  await setDate("1866-07-22");assert.equal(circuitOf("MI"),"Seventh Circuit");
  await setDate("1866-07-23");assert.equal(circuitOf("MI"),"Sixth Circuit");
  await setDate("1801-05-01");assert.equal(circuitOf("NW_TERR"),"Sixth Circuit");assert.equal(circuitOf("IN_TERR"),"Sixth Circuit");
  await setDate("1802-07-01");assert.equal(circuitOf("NW_TERR"),undefined);
  window.document.getElementById("districtTab").click();await sleep(250);
  assert(names().includes("District of New Jersey"),"District map failed after circuit toggle");
  window.document.getElementById("scotusTab").click();await sleep(100);
  assert.equal(dateInput.value,"1802-07-01");
  assert.equal(window.document.getElementById("historicalMap").hidden,false);
  const supreme=layer.features.find(f=>f.feature.properties.scotus);
  assert(supreme?.handlers.click,"Historical Supreme Court map must be clickable");
  supreme.handlers.click();await sleep(50);
  assert.equal(rosterPopup.title,"Supreme Court of the United States");
  assert(rosterPopup.records.some(r=>r.name.includes("Marshall")),"Supreme Court map click failed to load dated justices");
  assert(historyResults.textContent.includes("Marshall"),"Historical Supreme Court roster missing");
  window.document.getElementById("historyPresent").click();await sleep(100);
  assert.equal(window.document.getElementById("scotusMap").style.display,"block");
  assert.equal(window.document.getElementById("historicalContent").hidden,true);
  assert.equal(window.document.getElementById("schoolInput").disabled,false);
  window.document.getElementById("districtTab").click();
  assert.equal(window.document.getElementById("districtMap").style.display,"block");
  assert.equal(dateInput.value,dateInput.max);
  const slider=window.document.getElementById("historyYear");slider.value="1789";slider.dispatchEvent(new window.Event("input",{bubbles:true}));await sleep(250);
  assert.equal(dateInput.value,dateInput.min,"Founding slider must use first valid date");
  slider.value=slider.max;slider.dispatchEvent(new window.Event("input",{bubbles:true}));await sleep(100);
  assert.equal(dateInput.value,dateInput.max,"Rightmost slider position must return to present");
  assert.equal(window.document.getElementById("districtMap").style.display,"block");
  assert(errors.length===0,"Browser errors: "+errors.join("; "));
  assert(window.fjcHistoricalRecords?.length>4000,"FJC history records failed to load");
  assert(window.document.getElementById("historyCopyLink"),"Missing permalink copy control");
  console.log("PASS: district click, FJC roster loading, expanded boundary switching, navigation and date permalinks");
  console.log(JSON.stringify({records:window.fjcHistoricalRecords.length,features:layer.features.length}));
  window.close();
})().catch(e=>{console.error(e);process.exitCode=1;window.close();});
