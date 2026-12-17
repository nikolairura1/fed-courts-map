/* Historical court geography (separate from the live district, circuit and SCOTUS maps).
 * Date changes replace the geometry layer, following the Congressional Map's approach.
 * Source-matched and inferred historical lines remain visually distinguishable.
 */
document.addEventListener("DOMContentLoaded", () => {
  const panel=document.getElementById("historyPanel");
  const tab=document.getElementById("historyTab");
  const date=document.getElementById("historyDate");
  const slider=document.getElementById("historyYear");
  const status=document.getElementById("historicalGeoStatus");
  const box=document.getElementById("historicalMap");
  const previousChange=document.getElementById("historyPrevChange");
  const nextChange=document.getElementById("historyNextChange");
  const changeCount=document.getElementById("historyChangeCount");
  const layerSelect=document.getElementById("historyLayer");
  const circuitMode=()=>layerSelect?.value==="circuits";
  const palette={"Eastern Circuit":"#597ec2","Middle Circuit":"#cf8152","Southern Circuit":"#7f9952","First Circuit":"#7498c7","Second Circuit":"#9c73aa","Third Circuit":"#c39554","Fourth Circuit":"#67a58b","Fifth Circuit":"#bf6b6c","Sixth Circuit":"#8a91c3","Seventh Circuit":"#baa750","Eighth Circuit":"#73b2b7","Ninth Circuit":"#ae8f74","Tenth Circuit":"#83a568","Eleventh Circuit":"#d38caa","California Circuit":"#d4b96b","District of Columbia Circuit":"#7774a0"};
  if(!panel||!tab||!date||!slider||!status||!box||!window.L||!window.topojson)return;

  const map=L.map(box,{minZoom:2,maxZoom:10,worldCopyJump:false}).setView([38.8,-97],4);
  const styleCourt=feature=>({
    color:feature.properties.circuit?"#4a5058":feature.properties.quality==="verified-legal"?"#31584c":feature.properties.quality==="directory-inferred"?"#407b87":feature.properties.quality==="partial-legal"?"#956d28":"#777",
    weight:feature.properties.quality==="verified-legal"?1.5:feature.properties.quality==="directory-inferred"||feature.properties.quality==="partial-legal"?1.2:0.7,
    fillColor:feature.properties.circuit?palette[feature.properties.circuit]||"#77a6a0":feature.properties.quality==="verified-legal"?"#77a6a0":feature.properties.quality==="directory-inferred"?"#aed5da":feature.properties.quality==="partial-legal"?"#e7c78a":"#c8cdd0",
    fillOpacity:feature.properties.quality==="circuit-excluded"?.93:feature.properties.quality==="territorial-context"?.10:feature.properties.quality==="verified-legal"?.70:feature.properties.quality==="directory-inferred"||feature.properties.quality==="partial-legal"?.58:.27,
    dashArray:feature.properties.quality==="modern-reference"?"4 3":feature.properties.quality==="directory-inferred"||feature.properties.quality==="partial-legal"?"3 2":null
  });
  const layer=L.geoJSON(null,{style:styleCourt,onEachFeature:(f,l)=>{
    l.bindTooltip(f.properties.name,{sticky:true});
    if(f.properties.quality!=="territorial-context")l.on("click",()=>showCourt(f.properties,l));
  }}).addTo(map);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{
    attribution:"© OpenStreetMap contributors"
  }).addTo(map);
  const stateNames={
    AL:"Alabama",AK:"Alaska",AZ:"Arizona",AR:"Arkansas",CA:"California",CO:"Colorado",
    CT:"Connecticut",DE:"Delaware",FL:"Florida",GA:"Georgia",HI:"Hawaii",ID:"Idaho",
    IL:"Illinois",IN:"Indiana",IA:"Iowa",KS:"Kansas",KY:"Kentucky",LA:"Louisiana",
    ME:"Maine",MD:"Maryland",MA:"Massachusetts",MI:"Michigan",MN:"Minnesota",
    MS:"Mississippi",MO:"Missouri",MT:"Montana",NE:"Nebraska",NV:"Nevada",
    NH:"New Hampshire",NJ:"New Jersey",NM:"New Mexico",NY:"New York",
    NC:"North Carolina",ND:"North Dakota",OH:"Ohio",OK:"Oklahoma",OR:"Oregon",
    PA:"Pennsylvania",RI:"Rhode Island",SC:"South Carolina",SD:"South Dakota",
    TN:"Tennessee",TX:"Texas",UT:"Utah",VT:"Vermont",VA:"Virginia",WA:"Washington",
    WV:"West Virginia",WI:"Wisconsin",WY:"Wyoming",DC:"District of Columbia",
    PR:"Puerto Rico",GU:"Guam",VI:"Virgin Islands",MP:"Northern Mariana Islands"
  };
  const admission={"DE":"1787-12-07","PA":"1787-12-12","NJ":"1787-12-18","GA":"1788-01-02","CT":"1788-01-09","MA":"1788-02-06","MD":"1788-04-28","SC":"1788-05-23","NH":"1788-06-21","VA":"1788-06-25","NY":"1788-07-26","NC":"1789-11-21","RI":"1790-05-29","VT":"1791-03-04","KY":"1792-06-01","TN":"1796-06-01","OH":"1803-03-01","LA":"1812-04-30","IN":"1816-12-11","MS":"1817-12-10","IL":"1818-12-03","AL":"1819-12-14","ME":"1820-03-15","MO":"1821-08-10","AR":"1836-06-15","MI":"1837-01-26","FL":"1845-03-03","TX":"1845-12-29","IA":"1846-12-28","WI":"1848-05-29","CA":"1850-09-09","MN":"1858-05-11","OR":"1859-02-14","KS":"1861-01-29","WV":"1863-06-20","NV":"1864-10-31","NE":"1867-03-01","CO":"1876-08-01","ND":"1889-11-02","SD":"1889-11-02","MT":"1889-11-08","WA":"1889-11-11","ID":"1890-07-03","WY":"1890-07-10","UT":"1896-01-04","OK":"1907-11-16","NM":"1912-01-06","AZ":"1912-02-14","AK":"1959-01-03","HI":"1959-08-21"};
  let topology=null,stateAtlas=null,circuitHistory=null,periods=[],manifest=null,countyLookup={},visible=false,loadPromise=null,requestNumber=0;
  let statePolygons=new Map();
  const countyAtlases=new Map(), countyRequests=new Map();
  const atlasDate=d=>Number(d.replace(/-/g,''));
  async function loadCountyAtlas(state){
    if(countyAtlases.has(state))return;
    if(!countyRequests.has(state))countyRequests.set(state,fetchJSON('historical-county-atlas/'+state+'.json?v=2').then(t=>{if(t.type==='Topology'&&t.objects?.counties)countyAtlases.set(state,t);}).catch(()=>{}));
    await countyRequests.get(state);
  }
  async function prepareCountyAtlases(d){
    if(d>'2000-12-31')return;
    const states=new Set(periods.filter(p=>p.type==='county-groups'&&inside(p.start,p.end,d)).map(p=>p.state));
    if(d<'1820-03-15'){states.add('MA');states.add('ME');}
    if(d<'1863-06-20')states.add('VA');
    if(d>='1801-02-13')states.add('DC');
    await Promise.all([...states].map(loadCountyAtlas));
  }
  function datedCounties(state,d){
    const t=countyAtlases.get(state),n=atlasDate(d);
    if(!t||d>'2000-12-31')return null;
    const g=t.objects.counties.geometries.filter(x=>x.properties.s<=n&&n<=x.properties.e&&!(state==='LA'&&x.properties.type==='County'));
    return g.length?{t,g}:null;
  }
  function datedExterior(state,d){
    const a=datedCounties(state,d);return a?topojson.merge(a.t,a.g):null;
  }
  function historicCountyFeatures(info,d){
    const a=datedCounties(info.state,d);if(!a)return null;
    const {t,g}=a,features=[];
    for(const [index,court] of info.groups.entries()){
      const group=g.filter(x=>Math.abs(x.properties.a[info.start]||0)===index+1);
      if(!group.length)continue;
      const inferred=group.filter(x=>x.properties.a[info.start]<0).length;
      features.push(feature(topojson.merge(t,group),court.label,inferred?'partial-legal':'verified-legal',{
        court:court.label,roster_court:court.roster_court||court.label,state:info.state,source:info.source,historical_counties:true,county_count:group.length,inferred_count:inferred,
        geometry_note:'Date-specific Newberry historical county boundaries. '+(group.length-inferred)+' source-matched county areas; '+inferred+' inferred from historical succession, geographic overlap, neighboring districts or nearest assigned area. The atlas is generalized for map display; inferred boundaries are approximate.'
      }));
    }
    const unknown=g.filter(x=>!x.properties.a[info.start]);
    if(unknown.length)features.push(feature(topojson.merge(t,unknown),stateNames[info.state]+' — unresolved county boundaries','unverified',{
      state:info.state,source:info.source,historical_counties:true,unresolved_count:unknown.length,geometry_note:'Historical county or unorganized areas with no unambiguous court assignment: '+unknown.map(x=>x.properties.name).join(', ')+'.'
    }));
    return features;
  }
  const escape=v=>String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;")
    .replace(/>/g,"&gt;").replace(/"/g,"&quot;");
  const inside=(start,end,d)=>start<=d&&(!end||d<end);
  const selectedDate=()=>date.value||"1900-01-01";
  function stateGeometry(state) {
    if(statePolygons.has(state))return statePolygons.get(state);
    const geoms=topology.objects.districts.geometries.filter(g=>g.properties?.state===state);
    if(!geoms.length)return null;
    const merged=topojson.merge(topology,geoms);
    statePolygons.set(state,merged);
    return merged;
  }
  // Historical state/territory outlines from the Newberry Atlas, distributed
  // as TopoJSON by Lincoln Mullen. Dates in this atlas are inclusive at both ends.
  function atlasAt(d){
    if(!stateAtlas||d>"2000-12-31")return [];
    const n=Number(d.replace(/-/g,""));
    return stateAtlas.objects.states.geometries.filter(x=>x.properties.START_N<=n&&n<=x.properties.END_N);
  }
  function atlasState(state,d){
    // These parent states included distinct federal districts before statehood.
    // Do not paint their entire historical state as one judicial jurisdiction.
    if((state==="MA"&&d<"1820-03-15")||(state==="VA"&&d<"1863-06-20"))return null;
    const item=atlasAt(d).find(x=>x.properties.ABBR_NAME===state&&x.properties.TERR_TYPE==="State");
    return item?topojson.feature(stateAtlas,item).geometry:null;
  }
  function territoryFeatures(d){
    return atlasAt(d).filter(x=>["Territory","Unorganized Territory"].includes(x.properties.TERR_TYPE)).map(x=>
      feature(topojson.feature(stateAtlas,x).geometry,x.properties.FULL_NAME||x.properties.NAME,
        "territorial-context",{geometry_note:"Historical territorial outline for context only; no Article III district jurisdiction is asserted."}));
  }
  // Clip one polygon to a constant latitude. FJC specifies California's 1850
  // Northern/Southern court boundary as exactly 37 degrees N.
  function clipRing(ring,latitude,north) {
    if(!Array.isArray(ring)||ring.length<4)return null;
    const source=ring.slice(0,-1),output=[];
    const isInside=p=>north?p[1]>=latitude:p[1]<=latitude;
    for(let i=0;i<source.length;i++){
      const a=source[i],b=source[(i+1)%source.length],inA=isInside(a),inB=isInside(b);
      if(inA)output.push(a);
      if(inA!==inB && b[1]!==a[1]){
        const t=(latitude-a[1])/(b[1]-a[1]);
        output.push([a[0]+t*(b[0]-a[0]),latitude]);
      }
    }
    if(output.length<3)return null;
    output.push(output[0]);
    return output;
  }
  function clipState(g,latitude,north){
    const polys=g.type==="MultiPolygon"?g.coordinates:[g.coordinates];
    const clipped=[];
    for(const poly of polys){
      const outer=clipRing(poly[0],latitude,north);
      if(!outer)continue;
      const holes=poly.slice(1).map(r=>clipRing(r,latitude,north)).filter(Boolean);
      clipped.push([outer,...holes]);
    }
    return {type:"MultiPolygon",coordinates:clipped};
  }
  const feature=(geometry,name,quality,extra={})=>({
    type:"Feature",geometry,properties:{name,quality,...extra}
  });
  function observedPeriod(state,d){
    return periods.find(p=>p.state===state&&inside(p.start,p.end,d));
  }
  function countyPeriodFeatures(info,d) {
    if(d&&d<='2000-12-31'){
      const observed=historicCountyFeatures(info,d);if(observed)return observed;
    }
    if(info.atlas_only)return [];
    if(!topology.objects.counties||!info.groups||!Object.keys(countyLookup).length)return [];
    const groups=topology.objects.counties.geometries.filter(g=>g.properties?.state===info.state);
    const idOf=g=>String(g.id).padStart(5,"0");
    const matched=new Set();
    const features=[];
    for(const court of info.groups){
      const ids=Array.isArray(court.county_ids)?new Set(court.county_ids):null;
      const names=new Set(court.counties||[]);
      const selected=groups.filter(g=>ids?ids.has(idOf(g)):names.has(countyLookup[idOf(g)]));
      if(!selected.length)return [];
      // A county may consist of multiple polygons, but must belong to one court.
      const selectedIds=new Set(selected.map(idOf));
      if([...selectedIds].some(id=>matched.has(id)))return [];
      for(const id of selectedIds)matched.add(id);
      const geometry=topojson.merge(topology,selected);
      features.push(feature(geometry,court.label,info.partial?"partial-legal":"verified-legal",{
        court:court.label,roster_court:court.roster_court||court.label,state:info.state,source:info.source,
        geometry_note:info.note||"FJC statutory county assignments, drawn with modern county shapes. This is a reconstructed approximation, not a period county atlas."
      }));
    }
    const unknown=groups.filter(g=>!matched.has(idOf(g)));
    if(unknown.length){
      if(!info.partial)return [];
      features.push(feature(topojson.merge(topology,unknown),
        stateNames[info.state]+" — unresolved county boundaries","unverified",{
        state:info.state,source:info.source,geometry_note:"These modern county polygons could not be matched unambiguously to the historical legal assignments. Their district boundaries are not asserted."
      }));
    }
    return features;
  }
  function legalFeatures(d){
    const shapes=territoryFeatures(d);
    // Federal criminal jurisdiction in present-day Indian Territory, subject to tribal sovereignty and treaty limits.
    const indian=shapes.find(f=>f.properties.name==='Indian Territory');
    if(indian&&d>='1844-06-17'&&d<'1883-01-06'){
      const name=d<'1851-03-03'?'District of Arkansas':'Western District of Arkansas';
      Object.assign(indian.properties,{name:name+' — Indian Territory jurisdiction',court:name,roster_court:name,state:'AR',quality:'partial-legal',source:'https://www.fjc.gov/history/courts/us-district-courts-districts-arkansas-legislative-history',geometry_note:'The Arkansas federal district exercised limited jurisdiction in Indian Territory, subject to tribal sovereignty and treaty restrictions. The Newberry territorial outline depicts the portion in what is now Oklahoma, not the full possible reach of the statute.'});
    }else if(indian&&d>='1883-01-06'&&d<'1907-11-16'){
      Object.assign(indian.properties,{geometry_note:d<'1896-09-01'?'Federal territorial jurisdiction was divided among Arkansas, Kansas and Texas in 1883, with subsequent changes and territorial courts. Exact tribal and river boundaries have not yet been digitized.':'The prior Arkansas, Kansas and Texas federal district jurisdiction ended by September 1, 1896. Territorial courts continued; their internal geographic divisions have not yet been digitized.',source:'https://www.fjc.gov/history/courts/us-district-court-district-kansas-legislative-history'});
    }
    for(const [state,label] of Object.entries(stateNames)){
      if(admission[state] && d < admission[state] && !observedPeriod(state,d))continue;
      const info=observedPeriod(state,d);
      if(state==='DC'&&!info)continue;
      const historic=((state==='MA'&&d<'1820-03-15')||(state==='ME'&&d<'1820-03-15')||(state==='VA'&&d<'1863-06-20')||state==='DC')?datedExterior(state,d):atlasState(state,d);
      const geometry=historic||stateGeometry(state);
      if(!geometry)continue;
      if(info?.type==="county-groups"){
        // Florida's first split was a latitude line through the northern head of
        // Charlotte Harbor, not a county boundary. Approximate 26.95 N from modern
        // harbor geography (historical shoreline not surveyed here).
        if(state==='FL'&&info.start==='1847-02-23'&&historic){
          for(const [north,court] of [[true,'Northern District of Florida'],[false,'Southern District of Florida']]){
            shapes.push(feature(clipState(historic,26.95,north),court,'partial-legal',{court,state,source:info.source,historical_outline:true,geometry_note:'The 1847 act divided Florida along an east–west line through the northern point of Charlotte Harbor. This map estimates its latitude at 26.95° N; the precise 1847 shoreline location is unverified.'}));
          }
          continue;
        }
        // At Oklahoma statehood, the enabling act used the former territorial line,
        // not whole counties. Import the exact dated territorial polygons from the Atlas.
        if(state==="OK"&&info.start==="1907-11-16"&&stateAtlas){
          const old=atlasAt("1907-11-15");
          const borders=[["Indian Terr","Eastern District of Oklahoma"],["OK Terr","Western District of Oklahoma"]];
          if(borders.every(([abbr])=>old.some(x=>x.properties.ABBR_NAME===abbr))){
            for(const [abbr,court] of borders){const t=old.find(x=>x.properties.ABBR_NAME===abbr);shapes.push(feature(topojson.feature(stateAtlas,t).geometry,court,"verified-legal",{court,state,source:info.source,historical_outline:true,geometry_note:"The 1906 enabling act divided the state by the former Indian Territory and Oklahoma Territory. Newberry territorial outlines on November 15, 1907 reproduce the statutory division, including split counties."}));}
            continue;
          }
        }
        const legal=countyPeriodFeatures(info,d);
        if(legal.length)shapes.push(...legal);
        else shapes.push(feature(geometry,label+" — missing county crosswalk","unverified",{state}));
      }else if(info?.type==="latitude-split"){
        for(const [i,north] of [true,false].entries()){
          const clipped=clipState(geometry,info.latitude,north);
          if(!clipped.coordinates.length)continue;
          shapes.push(feature(clipped,info.labels[i],"verified-legal",{
            court:info.labels[i],state,source:info.source,historical_outline:Boolean(historic),geometry_note:"Historical latitude division rendered against "+(historic?"the Newberry historical state outline.":"the modern state outline.")
          }));
        }
      }else if(info?.type==="statewide"){
        const quality=info.quality==="directory-inferred"?"directory-inferred":"verified-legal";
        shapes.push(feature(geometry,info.label,quality,{
          court:info.label,roster_court:info.roster_court||info.label,state,source:info.source,
          historical_outline:Boolean(historic),geometry_note:historic?"Statewide legal judicial district rendered against the Newberry historical state outline.":(info.note||"Historically statewide judicial district; modern external state outline.")
        }));
      }else{
        shapes.push(feature(geometry,label+" — boundaries not yet reconstructed","unverified",{
          state,historical_outline:Boolean(historic),geometry_note:(historic?"Newberry historical state outline":"Modern state outline")+" for orientation only; no judicial district boundary is asserted."
        }));
      }
    }
    return {type:"FeatureCollection",features:shapes};
  }
  function presentFeatures(d){
    // Modern district geometries are reference-only unless a verified dated period
    // reconstructs a particular state's legal court boundaries.
    const geoms=topojson.feature(topology,topology.objects.districts);
    const replacements=new Map();
    for(const state of Object.keys(stateNames)){
      const period=observedPeriod(state,d);
      if(period?.type==="county-groups"){
        const shapes=countyPeriodFeatures(period,d);
        if(shapes.length)replacements.set(state,shapes);
      }else if(period?.type==="statewide"){
        const geometry=stateGeometry(state);
        if(geometry)replacements.set(state,[feature(
          geometry,period.label,period.quality==="directory-inferred"?"directory-inferred":"verified-legal",
          {state,court:period.label,source:period.source,
           roster_court:period.roster_court||period.label,geometry_note:period.note||"Statewide judicial district over modern state outline."}
        )]);
      }
    }
    const modern=geoms.features.filter(f=>!replacements.has(f.properties?.state)).map(f=>{
      const p=f.properties||{};
      return feature(f.geometry,p.name||"Federal judicial district","modern-reference",{
        code:p.jdcode,state:p.state,court:p.name,
        geometry_note:"Modern judicial district shape. Its historical accuracy has not been independently verified."
      });
    });
    return {type:"FeatureCollection",features:[...modern,...[...replacements.values()].flat()]};
  }
  function circuitFeatures(d){
    const snapshot=circuitHistory?.snapshots?.filter(p=>p.date<=d).at(-1);
    if(!snapshot)return null;
    const source=circuitHistory.source,byState=new Map();
    for(const [name,states] of Object.entries(snapshot.circuits))for(const st of states)byState.set(st,name);
    const shapes=territoryFeatures(d).filter(f=>!(byState.has("NW_TERR")&&f.properties.name==="Northwest Territory")&&!(byState.has("IN_TERR")&&f.properties.name==="Indiana Territory")&&!(byState.has("HI")&&f.properties.name==="Hawaii Territory")&&!(byState.has("AK")&&f.properties.name==="Alaska Territory"));
    const make=(geom,name,st,region)=>feature(geom,name+" — "+region,"verified-legal",{
      circuit:name,state:st,source,geometry_note:"Statutory geographic circuit membership on "+d+". State/territory-level reconstruction; documented district-wide exclusions are overlaid in gray; appeals from nonmember territories are not represented. Before 1869 most circuit courts had no dedicated circuit judges."
    });
    for(const [st,label] of Object.entries(stateNames)){
      const name=byState.get(st),beforeState=admission[st]&&d<admission[st];
      if(!name&&beforeState&&!observedPeriod(st,d))continue;
      if(!name&&["DC","PR","GU","VI","MP"].includes(st)&&!observedPeriod(st,d))continue;
      if(st==="WV"&&beforeState)continue;
      if(st==="DC"&&d<"1801-02-13")continue;
      if(st==="ME"&&beforeState&&!name&&!observedPeriod(st,d))continue;
      // Historical parent states must not absorb distinct judicial districts.
      let geom=null;
      if((st==="VA"||st==="MD")&&d>="1801-02-13"&&d<"1802-07-01"){
        const a=datedCounties(st,d),p=observedPeriod(st,d),idx=p?.groups.findIndex(g=>g.label==="District of Potomac");
        if(a&&idx>=0)geom=topojson.merge(a.t,a.g.filter(g=>Math.abs(g.properties.a[p.start]||0)!==idx+1));
      }
      if(!geom&&((st==="VA"&&d<"1863-06-20")||((st==="MA"||st==="ME")&&d<"1820-03-15")||st==="DC"))geom=datedExterior(st,d);
      if(!geom&&name&&beforeState){
        const territory=atlasAt(d).find(x=>x.properties.ABBR_NAME===st+" Terr");
        if(territory)geom=topojson.feature(stateAtlas,territory).geometry;
      }
      geom=geom||atlasState(st,d)||stateGeometry(st);
      if(!geom)continue;
      shapes.push(name?make(geom,name,st,label):feature(geom,label+" — not in a statutory circuit","circuit-excluded",{state:st,source:circuitHistory.exclusions_source,geometry_note:st==="DC"?"The District of Columbia had its own circuit court from 1801 to 1863 and a separate judicial system thereafter. Congress did not formally designate the District of Columbia Circuit until 1948. This is a documented historical status.":"A federal district court could exist without membership in a judicial circuit. In most such nineteenth-century districts it exercised circuit-court trial jurisdiction itself; appeals generally proceeded to the Supreme Court or a designated circuit court. This is a historical legal status, not missing map data."}));
    }
    for(const [key,abbr] of [["NW_TERR","NW Terr"],["IN_TERR","IN Terr"]]){
      const name=byState.get(key),t=atlasAt(d).find(x=>x.properties.ABBR_NAME===abbr);
      if(name&&t)shapes.push(make(topojson.feature(stateAtlas,t).geometry,name,key,t.properties.FULL_NAME));
    }
    // Overlay documented district exceptions to state-level circuit membership.
    for(const [st,court,start,end] of circuitHistory.exclusions||[]){
      if(!inside(start,end,d)||!byState.has(st))continue;
      const p=observedPeriod(st,d);
      if(p?.type!=="county-groups")continue;
      const match=countyPeriodFeatures(p,d).find(f=>f.properties.court===court);
      if(match)shapes.push(feature(match.geometry,court+" — not in a circuit","circuit-excluded",{state:st,court,roster_court:match.properties.roster_court||court,source:circuitHistory.exclusions_source,geometry_note:"This district exercised circuit-court trial powers itself but had no formal circuit membership at this date; appellate review generally lay with the Supreme Court or a designated circuit court. This is a documented historical status, not a missing boundary."}));
    }
    return {type:"FeatureCollection",features:shapes};
  }
  function isCircuitJudge(j,name){
    return (j.court_type.includes("Circuit")||j.court_type==="U.S. Court of Appeals")&&
      (j.court.endsWith(" for the "+name)||(name==="California Circuit"&&j.court==="U.S. Circuit Court for the Districts of California"));
  }
  function courtJudges(prop){
    const people=window.fjcHistoricalRecords||[];
    const d=selectedDate();
    return people.filter(j=>{
      if(j.start>d||(j.end&&d>=j.end))return false;
      if(prop.circuit)return isCircuitJudge(j,prop.circuit);
      if(j.court_type!=="U.S. District Court")return false;
      if(prop.map_ref)return j.map_ref===prop.map_ref;
      if(prop.code!=null)return j.map_ref==="district:"+prop.code;
      if(prop.court){
        const tail=(j.court.split(" for the ").pop()||"").toLowerCase();
        return tail===(prop.roster_court||prop.court).toLowerCase();
      }
      // In the state-outline fallback, no individual court's geography is implied.
      const name=stateNames[prop.state];
      return Boolean(name&&j.court.toLowerCase().includes(name.toLowerCase()));
    });
  }
  function showCourt(p,shape) {
    // Same selection flow as the Congressional Map: map click updates roster.
    const explicitCourt=p.quality!=="modern-reference" && p.quality!=="unverified" && Boolean(p.court);
    window.dispatchEvent(new CustomEvent("fjc-select-historical-court",{
      detail:p.circuit?{kind:"circuit",court:p.circuit,label:p.circuit}:explicitCourt
        ? {kind:"court",court:p.roster_court||p.court,label:p.name}
        : {kind:"state",state:stateNames[p.state]||p.state,label:stateNames[p.state]||p.name}
    }));
    clearHighlight();
    layer.eachLayer(candidate=>{
      const prop=candidate.feature.properties;
      if(candidate===shape||(p.circuit&&prop.circuit===p.circuit)){
        candidate.setStyle({color:"#172e3b",weight:3.5,dashArray:null});
        highlighted.push(candidate);
      }
    });
    shape.closeTooltip?.();
    const details=document.getElementById("historyBoundaryDetails");
    let html="<p>"+escape(p.geometry_note||"")+"</p>";
    const war=selectedDate()>="1860-12-20"&&selectedDate()<="1865-12-31";
    if(war&&["AL","AR","FL","GA","LA","MS","NC","SC","TN","TX","VA"].includes(p.state))html+='<p><strong>Civil War:</strong> This shows U.S. statutory jurisdiction, not actual wartime operations. Federal courts in Confederate-controlled territory generally could not hold sessions; there were exceptions. <a href="https://www.fjc.gov/history/public-speaking-resources/judiciary-during-us-civil-war" target="_blank" rel="noopener noreferrer">FJC wartime history</a>.</p>';
    if(p.source)html+='<p><a href="'+escape(p.source)+'" target="_blank" rel="noopener noreferrer">FJC legislative source</a></p>';
    if(p.circuit&&!courtJudges(p).length)html+="<p>No dedicated FJC circuit or appellate judge appointment on this date. Before 1869, most circuit courts were staffed by Supreme Court justices and district judges riding circuit.</p>";
    if(details)details.innerHTML=html;
  }
  const highlighted=[];
  function clearHighlight(){
    for(const shape of highlighted)shape.setStyle(styleCourt(shape.feature));
    highlighted.length=0;
    const details=document.getElementById("historyBoundaryDetails");
    if(details)details.innerHTML="";
  }
  window.addEventListener("fjc-clear-historical-court",clearHighlight);
  window.addEventListener("fjc-history-date-redraw",clearHighlight);

  async function fetchJSON(path){
    const response=await fetch(path);
    if(!response.ok)throw Error(path+": "+response.status);
    return response.json();
  }
  async function load(){
    if(loadPromise)return loadPromise;
    if(topology)return;
    loadPromise=(async()=>{
      const [topo,legislative,countyFile,circuits]=await Promise.all([
        fetchJSON("us.json"),fetchJSON("historical-boundary-periods.json"),fetchJSON("historical-county-names.json"),fetchJSON("historical-circuit-periods.json").catch(()=>null)
      ]);
      if(topo.type!=="Topology"||!topo.objects?.districts)throw Error("No district topology");
      if(!Array.isArray(legislative.periods))throw Error("No FJC periods");
      topology=topo;
      periods=legislative.periods;
      circuitHistory=circuits;
      countyLookup=countyFile.names || {};
      // The Atlas is independently sourced and only supplies exterior state/territory geometry.
      try{
        const a=await fetchJSON("historical-state-atlas.json");
        if(a.type==="Topology"&&Array.isArray(a.objects?.states?.geometries))stateAtlas=a;
      }catch(_){}
      // Optional prevalidated GIS snapshots; no file means source-based partial reconstruction.
      try{
        const m=await fetchJSON("historical-geography/manifest.json");
        if(m.status==="verified"&&Array.isArray(m.years))manifest=m;
      }catch(_){}
    })();
    try{await loadPromise;}finally{loadPromise=null;}
  }
  function datesOfChanges(){
    return [...new Set((circuitMode()?[...(circuitHistory?.snapshots||[]).map(p=>p.date),...(circuitHistory?.exclusions||[]).flatMap(x=>[x[2],x[3]])]: [...periods.map(p=>p.start),"1844-06-17","1883-01-06","1896-09-01"]).filter(x=>x>="1789-01-01"&&x<="2026-12-17"))].sort();
  }
  function updateChangeNavigation(){
    const dates=datesOfChanges(),d=selectedDate();
    if(previousChange)previousChange.disabled=!dates.some(x=>x<d);
    if(nextChange)nextChange.disabled=!dates.some(x=>x>d);
    if(changeCount)changeCount.textContent=dates.length+" documented boundary-change dates";
  }
  function jumpBoundary(direction){
    const dates=datesOfChanges(),today=selectedDate();
    const target=direction<0?dates.filter(d=>d<today).at(-1):dates.find(d=>d>today);
    if(!target)return;
    date.value=target;
    date.dispatchEvent(new Event("input",{bubbles:true}));
  }
  previousChange?.addEventListener("click",()=>jumpBoundary(-1));
  nextChange?.addEventListener("click",()=>jumpBoundary(1));
  async function updateMap(){
    if(!visible)return;
    const generation=++requestNumber;
    const d=selectedDate();
    slider.value=String(Number(d.slice(0,4)));
    updateChangeNavigation();
    if(!topology||loadPromise){status.textContent="Loading court boundaries…";try{await load();}catch(e){
      status.textContent="Historical court geometry could not load; the roster remains available.";
      console.error(e);return;
    }}
    let data=null;
    let explanation="";
    if(manifest&&!circuitMode()){
      const year=Number(d.slice(0,4));
      const item=manifest.years.find(v=>v.year===year);
      if(item){
        try{
          const raw=await fetchJSON("historical-geography/"+item.file);
          if(raw.type==="FeatureCollection"&&Array.isArray(raw.features)){
            data=raw;
            // Real shapefile imports must carry mapped court IDs.
            if(!data.features.every(f=>f.properties?.map_ref))data=null;
            else explanation="Verified historical district GIS for "+year+" (annual snapshot; not day-accurate).";
          }
        }catch(e){console.warn("Historical snapshot unavailable",e);}
      }
    }
    if(!data){
      await prepareCountyAtlases(d);
      if(generation!==requestNumber)return;
      if(circuitMode()&&circuitHistory){
        data=circuitFeatures(d);
        explanation="Colors identify statutory circuits; gray areas are not members or are territorial context. Click a circuit area to filter its FJC circuit/appellate service records. Gray district overlays indicate documented exclusions from the statutory circuits; some individual court-meeting exceptions remain unrepresented.";
      }else if(d>="2001-01-01"){
        data=presentFeatures(d);
        explanation="Teal: FJC county reconstructions; light teal: directory-supported statewide districts; amber: partial county crosswalks; gray: unverified geometry or modern reference.";
      }else{
        data=legalFeatures(d);
        explanation="Teal: source-matched districts; light teal: directory-supported statewide districts; amber: some county assignments inferred or partial; gray: contextual areas or unavailable geometry. Gaps in historical county assignments are filled by the best-supported approximation. County boundaries use the dated Newberry atlas where available.";
      }
    }
    if(generation!==requestNumber)return;
    if(!data)data={type:'FeatureCollection',features:[]};
    const legends=document.querySelectorAll('[data-district-legend]');
    const circuitLegend=document.getElementById('historyCircuitLegend');
    if(circuitLegend)circuitLegend.hidden=!circuitMode();
    const warNote=document.getElementById('historyWarNote');
    if(warNote)warNote.hidden=!(d>='1860-12-20'&&d<='1865-12-31');
    for(const legend of legends)legend.hidden=circuitMode();
    updateChangeNavigation();
    // A new year may change the legal court itself; don't leave the prior map
    // selection silently applied to a different geographic district.
    window.dispatchEvent(new Event("fjc-history-date-redraw"));
    layer.clearLayers();
    layer.addData(data);
    const backedStates=new Set(data.features.filter(f=>["verified-legal","directory-inferred","partial-legal"].includes(f.properties?.quality)).map(f=>f.properties.state));
    const historicCount=data.features.filter(f=>f.properties.historical_counties&&f.properties.court).length;
    const unresolved=data.features.reduce((n,f)=>n+(f.properties.unresolved_count||0),0);
    status.textContent=selectedDate()+" — "+explanation+(circuitMode()?" Circuits: "+new Set(data.features.map(f=>f.properties.circuit).filter(Boolean)).size+".":" Source-backed states: "+backedStates.size+".")+(historicCount?" Dated county districts: "+historicCount+"; unresolved county areas: "+unresolved+".":"");
    map.invalidateSize();
  }
  function onShow(){
    visible=true;
    // Defer until the tab's previous handler has unhidden the panel.
    setTimeout(()=>{map.invalidateSize();updateMap();},0);
  }
  tab.addEventListener("click",onShow);
  for(const id of ["districtTab","circuitTab","scotusTab"]){
    document.getElementById(id)?.addEventListener("click",()=>{visible=false;});
  }
  slider.addEventListener("input",()=>{
    const year=Number(slider.value);
    date.value=String(year).padStart(4,"0")+"-01-01";
    date.dispatchEvent(new Event("input",{bubbles:true}));
  });
  date.addEventListener("input",()=>{if(visible)updateMap();});
  layerSelect?.addEventListener("change",()=>{if(visible)updateMap();});
  window.addEventListener("fjc-historical-records-ready",()=>{if(visible)updateMap();});
});
