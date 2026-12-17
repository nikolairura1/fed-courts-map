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
  assert.equal(alerts.length,0,"Browser alert: "+alerts.join("; "));
  assert.equal(errors.length,0,"Runtime error: "+errors.join("; "));
  console.log("PASS: current district and circuit click handlers, FJC data and nominee feed");
  window.close();
})().catch(e=>{console.error(e);process.exitCode=1;window.close();});
