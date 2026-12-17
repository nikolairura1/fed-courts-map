/* Shared date and court-layer controller, plus historical FJC roster. */
document.addEventListener('DOMContentLoaded', () => {
  const historicalContent=document.getElementById('historicalContent');
  const presentButton=document.getElementById('historyPresent');
  const yearSlider=document.getElementById('historyYear');
  const tabs={districts:'districtTab',circuits:'circuitTab',scotus:'scotusTab'};
  const liveMaps={districts:'districtMap',circuits:'circuitMap',scotus:'scotusMap'};
  const historyPanel=document.getElementById('historyPanel');
  const dateInput=document.getElementById('historyDate');
  const mapLayer=document.getElementById('historyLayer');
  const params=new URL(window.location.href).searchParams;
  if(mapLayer && ['circuits','scotus'].includes(params.get('layer')))mapLayer.value=params.get('layer');
  const courtInput=document.getElementById('historyCourt');
  const nameInput=document.getElementById('historyJudge');
  const results=document.getElementById('historyResults');
  const status=document.getElementById('historyStatus');
  if (![historicalContent,historyPanel,dateInput,courtInput,nameInput,results,status,mapLayer,yearSlider].every(Boolean)) return;
  const escape=v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const courtSelection=document.getElementById('historyCourtSelection');
  const courtSelectionText=document.getElementById('historyCourtSelectionText');
  const clearCourt=document.getElementById('historyClearCourt');
  let selectedCourt=null;
  const copyLink=document.getElementById('historyCopyLink');
  const urlDate=new URL(window.location.href).searchParams.get('date');
  const urlView=new URL(window.location.href).searchParams.get('view');
  const now=new Date();
  const today=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
  dateInput.max=[today,dateInput.max].sort().at(-1);
  yearSlider.max=dateInput.max.slice(0,4);
  dateInput.value=dateInput.max;
  if(urlView==='history' && /^\d{4}-\d{2}-\d{2}$/.test(urlDate||'') &&
      urlDate>=dateInput.min && urlDate<=dateInput.max)dateInput.value=urlDate;
  function saveHistoryUrl(active){
    try{
      const url=new URL(window.location.href);
      if(active){url.searchParams.set('view','history');url.searchParams.set('date',dateInput.value);}
      else{url.searchParams.delete('view');url.searchParams.delete('date');}
      if(mapLayer.value!=='districts')url.searchParams.set('layer',mapLayer.value);else url.searchParams.delete('layer');
      window.history.replaceState(null,'',url.toString());
    }catch(e){console.warn('Unable to update history URL:',e);}
  }
  copyLink?.addEventListener('click',async()=>{
    const url=new URL(window.location.href);
    if(dateInput.value!==dateInput.max){url.searchParams.set('view','history');url.searchParams.set('date',dateInput.value);}
    else{url.searchParams.delete('view');url.searchParams.delete('date');}
    if(mapLayer.value!=='districts')url.searchParams.set('layer',mapLayer.value);else url.searchParams.delete('layer');
    if(navigator.clipboard?.writeText){
      try{await navigator.clipboard.writeText(url.toString());copyLink.textContent='Link copied';}
      catch(e){copyLink.textContent='Copy the page URL from the address bar';}
    }else{
      copyLink.textContent='Copy the page URL from the address bar';
    }
  });
  let records=[];
  let loaded=false;
  let loading=null;
  function render() {
    if(!loaded)return [];
    const date=dateInput.value;
    const court=courtInput.value.toLowerCase().trim();
    const name=nameInput.value.toLowerCase().trim();
    const list=records.filter(j=>j.start<=date && (!j.end||date<j.end) &&
      (selectedCourt || (mapLayer.value==='scotus'?/supreme court/i.test(j.court_type):mapLayer.value==='circuits'?(j.court_type.includes('Circuit')||j.court_type==='U.S. Court of Appeals'):j.court_type==='U.S. District Court')) &&
      (!court||j.court.toLowerCase().includes(court)) &&
      (!name||j.name.toLowerCase().includes(name)) &&
      (!selectedCourt ||
        (selectedCourt.kind==='map' && j.map_ref===selectedCourt.map_ref) ||
        (selectedCourt.kind==='court' &&
         (j.court.toLowerCase()===selectedCourt.court.toLowerCase() ||
          j.court.toLowerCase()==='u.s. district court for the '+selectedCourt.court.toLowerCase())) ||
        (selectedCourt.kind==='circuit' && (j.court_type.includes('Circuit')||j.court_type==='U.S. Court of Appeals') && (j.court.endsWith(' for the '+selectedCourt.court)||(selectedCourt.court==='California Circuit'&&j.court==='U.S. Circuit Court for the Districts of California'))) ||
        (selectedCourt.kind==='state' && j.court_type==='U.S. District Court' &&
         j.court.toLowerCase().endsWith(' of '+selectedCourt.state.toLowerCase()))));
    list.sort((a,b)=>a.court.localeCompare(b.court)||a.name.localeCompare(b.name));
    status.textContent=list.length.toLocaleString()+' judicial appointments serving on '+date+
      (selectedCourt?' · '+selectedCourt.label:'')+' (including senior judges).';
    if(!list.length){results.innerHTML='<p>No FJC service records match these filters.</p>';return list;}
    const shown=list.slice(0,250);
    let html='<table class="historical-roster"><thead><tr><th>Judge</th><th>Court</th><th>Service dates</th><th>Status</th><th>Appointed by</th></tr></thead><tbody>';
    for(const j of shown){
      const senior=Boolean(j.senior && j.senior<=date);
      const link=j.nid?'https://www.fjc.gov/node/'+encodeURIComponent(j.nid):'';
      html+='<tr><td>'+(link?'<a target="_blank" rel="noopener noreferrer" href="'+link+'">'+escape(j.name)+'</a>':escape(j.name))+
        '</td><td>'+escape(j.court)+'</td><td>'+escape(j.start)+' – '+escape(j.end||'present')+
        '</td><td>'+(senior?'Senior':'Active')+'</td><td>'+escape(j.president)+'</td></tr>';
    }
    html+='</tbody></table>';
    if(list.length>shown.length) html+='<p>Showing first 250 matches. Narrow the court or name filter to see more.</p>';
    results.innerHTML=html;
    return list;
  }
  async function loadHistory(){
    if(loaded||loading)return loading;
    loading=(async()=>{
      try{
        status.textContent='Loading historical FJC roster…';
        const response=await fetch('historical-judges.json',{cache:'no-store'});
        if(!response.ok)throw new Error('History data not published yet');
        const data=await response.json();
        if(!Array.isArray(data.records)||data.records.length<4000)
          throw new Error('Historical roster was incomplete');
        records=data.records.filter(j=>j && j.name && j.court && j.start);
        loaded=true;
        window.fjcHistoricalRecords = records;
        window.dispatchEvent(new Event("fjc-historical-records-ready"));
        render();
      }catch(e){
        console.error('Historical roster:',e);
        status.textContent='Historical records are not yet available. The live judicial maps are unaffected.';
      }finally{loading=null;}
    })();
    return loading;
  }
  window.fjcGetHistoryRecords=async()=>{await loadHistory();return records;};
  window.addEventListener('fjc-select-historical-court',async event=>{
    const detail=event.detail || {};
    if(!detail.kind || !detail.label)return;
    selectedCourt={kind:detail.kind,court:detail.court||'',state:detail.state||'',map_ref:detail.map_ref||'',label:detail.label};
    const requested=selectedCourt, requestedDate=dateInput.value;
    if(courtSelection) courtSelection.hidden=false;
    if(courtSelectionText) courtSelectionText.textContent=
      (detail.kind==='state'?'Statewide historical roster: ':detail.kind==='circuit'?'Selected judicial circuit: ':'Selected judicial district: ')+detail.label;
    // The map determines exact court identity; clear free-text filters to avoid an apparent empty result.
    courtInput.value='';
    nameInput.value='';
    let list=render();
    if(!loaded){await loadHistory();if(!loaded||selectedCourt!==requested||dateInput.value!==requestedDate)return;list=render();}
    const note=detail.kind==='circuit'&&!list.length?'Before 1869, many circuit courts were staffed by Supreme Court justices and district judges riding circuit, rather than dedicated circuit judges.':'';
    window.fjcShowHistoricalRoster?.({title:detail.label,date:requestedDate,records:list,kind:detail.kind,note});
  });
  async function viewJustices(){
    const date=dateInput.value;
    await loadHistory();
    if(!loaded||mapLayer.value!=='scotus'||dateInput.value!==date||date===dateInput.max)return;
    courtInput.value='';nameInput.value='';
    window.fjcShowHistoricalRoster?.({title:'Supreme Court of the United States',date,records:render(),kind:'scotus'});
  }
  document.getElementById('historyViewJustices')?.addEventListener('click',viewJustices);
  window.addEventListener('fjc-view-historical-justices',viewJustices);
  window.addEventListener('fjc-history-date-redraw',()=>{
    if(!selectedCourt)return;
    selectedCourt=null;
    if(courtSelection)courtSelection.hidden=true;
    render();
  });
  clearCourt?.addEventListener('click',()=>{
    selectedCourt=null;
    if(courtSelection) courtSelection.hidden=true;
    render();
    window.dispatchEvent(new Event('fjc-clear-historical-court'));
  });
  let displayedMap='districts';
  function syncView(){
    if(!dateInput.value||dateInput.value<dateInput.min||dateInput.value>dateInput.max)return;
    const past=dateInput.value!==dateInput.max;
    const kind=mapLayer.value;
    const nextMap=past?'historical':kind;
    const registry=window.fjcMapViews||{};
    const old=registry[displayedMap], next=registry[nextMap];
    let viewport=null;
    if(old&&next&&old!==next&&old.getCenter&&old.getZoom)viewport=[old.getCenter(),old.getZoom()];
    for(const [key,id] of Object.entries(liveMaps)){
      document.getElementById(id).style.display=(!past&&kind===key)?'block':'none';
      document.getElementById(tabs[key])?.setAttribute('aria-pressed',String(kind===key));
    }
    historicalContent.hidden=!past;
    const historicMap=document.getElementById('historicalMap');
    historicMap.hidden=false;
    document.getElementById('historyViewJustices').hidden=kind!=='scotus';
    document.getElementById('historicalGeoStatus').hidden=false;
    document.getElementById('historyBoundaryNav').hidden=kind==='scotus';
    if(kind==='scotus'){
      for(const legend of document.querySelectorAll('[data-district-legend],#historyCircuitLegend,#historyWarNote'))legend.hidden=true;
    }
    const schoolInput=document.getElementById('schoolInput');
    if(schoolInput){
      schoolInput.disabled=false;
      schoolInput.placeholder='Search degrees and teaching institutions';
      schoolInput.title=past?'Search FJC academic connections of judges serving on this date (lifetime records).':'';
    }
    for(const id of ['searchBtn','clearBtn'])document.getElementById(id).disabled=false;
    if(past)document.getElementById('suggestions').style.display='none';
    presentButton.disabled=!past;
    yearSlider.value=dateInput.value.slice(0,4);
    displayedMap=nextMap;
    if(next){
      next.invalidateSize();
      if(viewport)next.setView(viewport[0],viewport[1],{animate:false});
    }
    window.dispatchEvent(new Event('fjc-history-date-redraw'));
    if(past){loadHistory();render();}
    saveHistoryUrl(past);
    window.dispatchEvent(new CustomEvent('fjc-timeline-view',{detail:{past,kind}}));
  }
  for(const [kind,id] of Object.entries(tabs)){
    document.getElementById(id)?.addEventListener('click',()=>{
      mapLayer.value=kind;
      syncView();
    });
  }
  mapLayer.addEventListener('change',syncView);
  [courtInput,nameInput].forEach(input=>input.addEventListener('input',render));
  dateInput.addEventListener('input',syncView);
  presentButton.addEventListener('click',()=>{
    dateInput.value=dateInput.max;
    syncView();
  });
  // Run after both map scripts register listeners, including when restoring old history links.
  setTimeout(syncView,0);
});
