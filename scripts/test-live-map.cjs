#!/usr/bin/env node
// Smoke-test the actual live district and circuit click handlers with current FJC data.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {JSDOM}=require("jsdom"),topojson=require("topojson-client");
const dom=new JSDOM(fs.readFileSync("index.html","utf8"),{url:"https://example.org/",runScripts:"outside-only"});
const {window}=dom, layers=[],errors=[],alerts=[];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
window.alert=msg=>alerts.push(msg);
window.console={...console,error:(...x)=>errors.push(x.map(String).join(" "))};
const fakeShape=f=>{
  const handlers={};
  const obj={feature:f,handlers,on:(n,fn)=>{handlers[n]=fn;return obj;},
    bindPopup:()=>obj,setStyle:()=>obj,bringToFront:()=>obj};
  return obj;
};
window.L={
  map:()=>{const m={setView:()=>m,invalidateSize:()=>m,fitBounds:()=>m};return m;},
  tileLayer:()=>({addTo:()=>{}}),
  control:{attribution:()=>{const a={addTo:()=>a,addAttribution:()=>a};return a;}},
  geoJSON:(data,opts)=>{
    const f=(data?.features||[]).map(feature=>{
      const shape=fakeShape(feature);
      opts?.onEachFeature?.(feature,shape);
      return shape;
    });
    const layer={features:f,addTo:()=>layer,getBounds:()=>[[24,-125],[49,-66]]};
    layers.push(layer);
    return layer;
  }
};
window.topojson=topojson;
window.fetch=async url=>{
  const rel=String(url).split("?")[0];
  const filename=path.resolve(process.cwd(),rel);
  if(!filename.startsWith(process.cwd()+path.sep)||!fs.existsSync(filename))
    return {ok:false,status:404};
  return {ok:true,json:async()=>JSON.parse(fs.readFileSync(filename,"utf8"))};
};
window.eval(fs.readFileSync("court-colors.js","utf8"));
window.eval(fs.readFileSync("judge-search.js","utf8"));
window.eval(fs.readFileSync("script.js","utf8"));
(async()=>{
  await sleep(650);
  assert.equal(layers.length,3,"Expected district, circuit, SCOTUS layers");
  const district=layers[2].features.find(x=>String(x.feature.properties.jdcode)==="36");
  assert(district?.handlers.click,"Western District of Louisiana click handler missing");
  district.handlers.click();
  const popup=window.document.getElementById("judge-popup");
  assert.equal(popup?.style.display,"block","District popup did not open");
  assert(window.document.getElementById("judge-popup-content").innerHTML.includes("Louisiana"),
    "District popup did not show selected district");
  assert(window.document.getElementById("judge-popup-content").textContent.includes("Professional career"),"Modern court roster missing work history");
  const circuit=layers[1].features.find(x=>String(x.feature.properties.jdcode)==="36");
  assert(circuit?.handlers.click,"Circuit click handler missing");
  circuit.handlers.click();
  assert(window.document.getElementById("judge-popup-content").innerHTML.includes("Circuit"),
    "Circuit popup did not open");
  window.fjcShowHistoricalRoster({title:"District of Example",date:"1900-01-01",records:[{name:"Historical Judge",nid:"123",start:"1890-01-01",end:"1910-01-01",president:"Benjamin Harrison"}],kind:"court"});
  assert.equal(popup.style.display,"block");
  const historic=window.document.getElementById("judge-popup-content");
  assert(historic.textContent.includes("Historical Judge")&&historic.textContent.includes("No Photo")&&historic.textContent.includes("Not yet available")&&historic.textContent.includes("Active Judges"),"Historical roster modal placeholders missing");
  assert(historic.querySelector('a[href="https://www.fjc.gov/node/123"]'),"Historical FJC biography link missing");
  window.fjcShowHistoricalRoster({title:"Supreme Court",date:"1802-01-01",records:[{name:"John Marshall",nid:"1",start:"1801-02-04",president:"John Adams",education:[{school:"College of William and Mary",degree:"",year:"1780"}],professional_career:["Private practice, Virginia"]}],kind:"scotus"});
  assert(historic.textContent.includes("College of William and Mary")&&historic.textContent.includes("1780")&&historic.textContent.includes("Private practice, Virginia")&&historic.textContent.includes("Federalist"),"FJC historical biography or president not populated");
  assert(historic.querySelector('img[alt="John Adams"][src="presidents.jpg"]'),"Historical president portrait missing or not locally hosted");
  assert(historic.querySelector('a.president-portrait[href*="commons.wikimedia.org"]'),"Historical portrait attribution missing");
  assert.equal(popup.style.left,"50%","Popup not centered");
  assert.equal(popup.style.boxSizing,"border-box","Popup width must include padding");
  assert(window.document.querySelector('.related-map a[href="https://nikolairura1.github.io/congress-map/"] img[src="congress-liberty.webp"]'),"Congress map artwork/link missing");
  assert.equal(window.document.querySelectorAll('.curtain-frame img').length,3,"Responsive curtain assets missing");
  const date=window.document.getElementById("historyDate");date.value="1802-01-01";
  window.fjcHistoricalRecords=[{nid:"1",name:"John Marshall",start:"1801-02-04",end:"1835-07-06",court:"Supreme Court of the United States",education:[{school:"College of William and Mary",year:"1780"}],professional_career:[]},{nid:"2",name:"Future Judge",start:"1900-01-01",court:"District Court",education:[{school:"College of William and Mary",year:"1890"}],professional_career:[]}];
  window.document.getElementById("schoolInput").value="William and Mary";window.document.getElementById("searchBtn").click();await sleep(50);
  assert(historic.textContent.includes("John Marshall")&&!historic.textContent.includes("Future Judge"),"Historical academic search must filter judicial service date");
  assert(window.document.getElementById("judge-popup-content").textContent.includes("John Marshall"),"Historical background search missing");
  date.value=date.max;
  const searchInput=window.document.getElementById("schoolInput");
  searchInput.value="Marshall John";searchInput.dispatchEvent(new window.Event("input"));await sleep(50);
  assert([...window.document.querySelectorAll("#suggestions button")].some(b=>b.textContent==="John Marshall · Judges"),"Historical judge-name autocomplete missing");
  window.document.getElementById("searchBtn").click();await sleep(50);
  assert(historic.textContent.includes("John Marshall")&&historic.textContent.includes("Not serving")&&historic.textContent.includes("1835-07-06"),"Historical name search from present must return full service history");
  assert(historic.querySelector('a[href*="date=1801-02-04"]'),"Name results must link to service start date");
  const profile={gender:"Female",race:"African American",birth_date:"1972-08-15",birth_state:"OH"};
  const samples=[{nid:"99",name:"Test",court:"U.S. District Court for the Southern District of Ohio",start:"2010-01-01",president:"Barack Obama",education:[{school:"University of Alabama School of Law",degree:"J.D.",year:"2000"}],professional_career:["U.S. Army Reserve, 1992-1999","Assistant U.S. attorney, 2001-2009"]}];
  const search=window.fjcJudgeSearch, catalog=search.catalog(samples,{"99":profile},{"Barack Obama":"Democrat"});
  for(const q of ["Female","African American","Leo","Born in state of district","Army Reserve","Federal executive","SEC","Democrat","Barack Obama"]){assert(search.run(q,search.find(q,catalog),samples,{"99":profile},"2020-01-01").length===1,"Background search missing "+q);}
  const names=[{nid:"100",name:"Sandra Day O'Connor",court:"Supreme Court",start:"1981-09-25",end:"2006-01-31",education:[]},{nid:"101",name:"John G. Roberts Jr.",court:"Supreme Court",start:"2005-09-29",education:[]}];
  const nameCatalog=search.catalog(names,{},{});
  for(const query of ["OConnor","Sandra O'Connor","O'Connor Sandra","Roberts John","John Roberts","John G Roberts Jr"]){
    assert.equal(search.run(query,search.find(query,nameCatalog),names,{},null).length,1,"Flexible name lookup failed: "+query);
  }
  assert.equal(search.run("Roberts",search.find("Roberts",nameCatalog),names,{},"2000-01-01").length,0,"Name service date must still be respected by dated counts");
  assert.equal(search.run("Iraq War",search.find("Iraq War",catalog),samples,{"99":profile},"2020-01-01").length,0,"Do not infer wartime deployment");
  const deployment={...samples[0],professional_career:["U.S. Marine Corps Reserve colonel, 1999-; Senior defense counsel, Iraq, 2004; Senior legal mentor to the Afghanistan National Army, Afghanistan, 2008-2009"]};
  assert(search.run("Iraq War",search.find("Iraq War",catalog),[deployment],{}, "2020-01-01").length===1,"Explicit service in Iraq must be recognized");
  assert(search.run("War in Afghanistan",search.find("War in Afghanistan",catalog),[deployment],{}, "2020-01-01").length===1,"Explicit Afghanistan posting must be recognized");
  assert.equal(alerts.length,0,"Browser alert: "+alerts.join("; "));
  assert.equal(errors.length,0,"Runtime error: "+errors.join("; "));
  console.log("PASS: current district and circuit click handlers, FJC data and nominee feed");
  window.close();
})().catch(e=>{console.error(e);process.exitCode=1;window.close();});
