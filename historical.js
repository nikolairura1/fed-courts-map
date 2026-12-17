/* Historical judicial roster. Intentionally independent of the live Leaflet maps. */
document.addEventListener('DOMContentLoaded', () => {
  const historyTab=document.getElementById('historyTab');
  const historyPanel=document.getElementById('historyPanel');
  const dateInput=document.getElementById('historyDate');
  const mapLayer=document.getElementById('historyLayer');
  if(mapLayer && new URL(window.location.href).searchParams.get('layer')==='circuits')mapLayer.value='circuits';
  const courtInput=document.getElementById('historyCourt');
  const nameInput=document.getElementById('historyJudge');
  const results=document.getElementById('historyResults');
  const status=document.getElementById('historyStatus');
  if (![historyTab,historyPanel,dateInput,courtInput,nameInput,results,status].every(Boolean)) return;
  const escape=v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const courtSelection=document.getElementById('historyCourtSelection');
  const courtSelectionText=document.getElementById('historyCourtSelectionText');
  const clearCourt=document.getElementById('historyClearCourt');
  let selectedCourt=null;
  const copyLink=document.getElementById('historyCopyLink');
  const urlDate=new URL(window.location.href).searchParams.get('date');
  const urlView=new URL(window.location.href).searchParams.get('view');
  if(urlView==='history' && /^\d{4}-\d{2}-\d{2}$/.test(urlDate||'') &&
      urlDate>=dateInput.min && urlDate<=dateInput.max)dateInput.value=urlDate;
  function saveHistoryUrl(active){
    try{
      const url=new URL(window.location.href);
      if(active){url.searchParams.set('view','history');url.searchParams.set('date',dateInput.value);if(mapLayer?.value==='circuits')url.searchParams.set('layer','circuits');else url.searchParams.delete('layer');}
      else{url.searchParams.delete('view');url.searchParams.delete('date');url.searchParams.delete('layer');}
      window.history.replaceState(null,'',url.toString());
    }catch(e){console.warn('Unable to update history URL:',e);}
  }
  copyLink?.addEventListener('click',async()=>{
    const url=new URL(window.location.href);
    url.searchParams.set('view','history');
    url.searchParams.set('date',dateInput.value);
    if(mapLayer?.value==='circuits')url.searchParams.set('layer','circuits');else url.searchParams.delete('layer');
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
    if(!loaded)return;
    const date=dateInput.value;
    const court=courtInput.value.toLowerCase().trim();
    const name=nameInput.value.toLowerCase().trim();
    const list=records.filter(j=>j.start<=date && (!j.end||date<j.end) &&
      (!court||j.court.toLowerCase().includes(court)) &&
      (!name||j.name.toLowerCase().includes(name)) &&
      (!selectedCourt ||
        (selectedCourt.kind==='court' &&
         (j.court.toLowerCase()===selectedCourt.court.toLowerCase() ||
          j.court.toLowerCase()==='u.s. district court for the '+selectedCourt.court.toLowerCase())) ||
        (selectedCourt.kind==='circuit' && (j.court_type.includes('Circuit')||j.court_type==='U.S. Court of Appeals') && (j.court.endsWith(' for the '+selectedCourt.court)||(selectedCourt.court==='California Circuit'&&j.court==='U.S. Circuit Court for the Districts of California'))) ||
        (selectedCourt.kind==='state' && j.court_type==='U.S. District Court' &&
         j.court.toLowerCase().endsWith(' of '+selectedCourt.state.toLowerCase()))));
    list.sort((a,b)=>a.court.localeCompare(b.court)||a.name.localeCompare(b.name));
    status.textContent=list.length.toLocaleString()+' judicial appointments serving on '+date+
      (selectedCourt?' · '+selectedCourt.label:'')+' (including senior judges).';
    if(!list.length){results.innerHTML='<p>No FJC service records match these filters.</p>';return;}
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
  window.addEventListener('fjc-select-historical-court',event=>{
    const detail=event.detail || {};
    if(!detail.kind || !detail.label)return;
    selectedCourt={kind:detail.kind,court:detail.court||'',state:detail.state||'',label:detail.label};
    if(courtSelection) courtSelection.hidden=false;
    if(courtSelectionText) courtSelectionText.textContent=
      (detail.kind==='state'?'Statewide historical roster: ':detail.kind==='circuit'?'Selected judicial circuit: ':'Selected judicial district: ')+detail.label;
    // The map determines exact court identity; clear free-text filters to avoid an apparent empty result.
    courtInput.value='';
    nameInput.value='';
    render();
  });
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
  historyTab.addEventListener('click',()=>{
    for(const id of ['districtMap','circuitMap','scotusMap']){
      const el=document.getElementById(id);
      if(el)el.style.display='none';
    }
    historyPanel.hidden=false;
    saveHistoryUrl(true);
    loadHistory();
  });
  for(const id of ['districtTab','circuitTab','scotusTab'])
    document.getElementById(id)?.addEventListener('click',()=>{historyPanel.hidden=true;saveHistoryUrl(false);});
  mapLayer?.addEventListener('change',()=>saveHistoryUrl(!historyPanel.hidden));
  [dateInput,courtInput,nameInput].forEach(input=>input.addEventListener('input',render));
  dateInput.addEventListener('input',()=>{if(!historyPanel.hidden)saveHistoryUrl(true);});
  if(urlView==='history')setTimeout(()=>historyTab.click(),0);
});
