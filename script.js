document.addEventListener("DOMContentLoaded", async () => {
  // const msg = document.createElement("div");
  // msg.style.padding = "10px";
  // msg.style.background = "#ffeecc";
  // msg.style.border = "1px solid #ccaa66";
  // msg.style.marginBottom = "10px";
  // msg.style.fontFamily = "monospace";
  // document.body.prepend(msg);

  if (typeof L === "undefined") {
    // msg.textContent = "❌ Leaflet did not load";
    return;
  }
  if (typeof topojson === "undefined") {
    // msg.textContent = "❌ topojson-client did not load";
    return;
  }

  // msg.textContent = "✅ Leaflet + topojson-client loaded";

  // CSS owns the frame dimensions. No viewport-specific pixel offsets in JS.
  window.addEventListener('resize', () => {
    for (const map of [districtMap, circuitMap, scotusMap]) map.invalidateSize();
  });

  function hasNaN(obj) {
    if (typeof obj !== 'object' || obj === null) return false;
    for (const key in obj) {
      if (obj.hasOwnProperty(key)) {
        const value = obj[key];
        if (typeof value === 'number' && isNaN(value)) return true;
        if (typeof value === 'object' && hasNaN(value)) return true;
      }
    }
    return false;
  }

// -------------------- MOBILE-SAFE POPUP (drop-in) --------------------
function ensureJudgePopup() {
  let popup = document.getElementById("judge-popup");
  let backdrop = document.getElementById("judge-popup-backdrop");

  if (!backdrop) {
    backdrop = document.createElement("div");
    backdrop.id = "judge-popup-backdrop";
    Object.assign(backdrop.style, {
      position: "fixed",
      inset: "0",
      background: "rgba(0,0,0,0.35)",
      zIndex: "9998",
      display: "none",
      touchAction: "none"
    });
    backdrop.addEventListener("click", () => hideJudgePopup());
    document.body.appendChild(backdrop);
  }

  if (!popup) {
    popup = document.createElement("div");
    popup.id = "judge-popup";
    Object.assign(popup.style, {
      position: "fixed",
      top: "8vh",
      left: "5vw",
      width: "90vw",
      height: "84vh",
      background: "white",
      border: "1px solid #111",
      borderRadius: "10px",
      padding: "12px",
      overflow: "auto",
      zIndex: "9999",
      display: "none",
      WebkitOverflowScrolling: "touch", // smooth iOS scroll
      touchAction: "pan-y"              // allow scrolling inside popup
    });

    // Close button (not inline onclick)
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.textContent = "Close";
    closeBtn.id = "judge-popup-close";
    Object.assign(closeBtn.style, {
      position: "sticky",
      top: "0",
      float: "right",
      padding: "8px 12px",
      margin: "0 0 10px 10px",
      border: "1px solid #999",
      borderRadius: "8px",
      background: "#f5f5f5",
      cursor: "pointer",
      zIndex: "10000"
    });
    closeBtn.addEventListener("click", () => hideJudgePopup());

    // Content container
    const content = document.createElement("div");
    content.id = "judge-popup-content";

    popup.appendChild(closeBtn);
    popup.appendChild(content);
    document.body.appendChild(popup);
  }

  // ESC to close (desktop)
  if (!window.__judgePopupEscHooked) {
    window.__judgePopupEscHooked = true;
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") hideJudgePopup();
    });
  }

  return { popup, backdrop };
}

function showJudgePopup(html) {
  const { popup, backdrop } = ensureJudgePopup();
  const content = document.getElementById("judge-popup-content");
  content.innerHTML = html;

  backdrop.style.display = "block";
  popup.style.display = "block";

  // Prevent map from eating taps while popup is open
  document.body.style.overflow = "hidden";

  // Update table headers with sort indicators
  updateTableHeaders();
}

function hideJudgePopup() {
  const popup = document.getElementById("judge-popup");
  const backdrop = document.getElementById("judge-popup-backdrop");
  if (popup) popup.style.display = "none";
  if (backdrop) backdrop.style.display = "none";
  document.body.style.overflow = "";
}
// --------------------------------------------------------------------


  // --------------------------------------------------------------------------
  // Portrait helpers
  // --------------------------------------------------------------------------
// --------------------------------------------------------------------------
function cleanWikiTitle(t) {
  let s = String(t || "")
    .trim()
    .replace(/ /g, "_")
    .replace(/_+$/g, ""); // remove trailing underscores

  // Preserve dots that are part of canonical Wikipedia suffixes
  // (these often appear in real page titles, e.g., "..._Jr.")
  const endsWithDotSuffix = /(?:_Jr\.|_Sr\.|_St\.)$/i.test(s);

  // Otherwise strip trailing periods (from bad data like "Foo." or "Bar..")
  if (!endsWithDotSuffix) {
    s = s.replace(/\.+$/, "");
  }

  // Apply your alias map (if you defined it above)
  if (typeof WIKI_TITLE_ALIASES !== "undefined" && WIKI_TITLE_ALIASES[s]) {
    s = WIKI_TITLE_ALIASES[s];
  }

  return s;
}

  // Fix malformed thumb URLs that end at the filename:
  // .../commons/thumb/a/ab/Foo.jpg  ->  .../commons/thumb/a/ab/Foo.jpg/250px-Foo.jpg
  function fixCommonsThumbUrl(url, width = 150) {
    if (!url || typeof url !== "string") return url;

    // Already a correctly formed thumbnail URL
    if (url.includes("/thumb/") && /\/\d+px-/.test(url)) return url;

    const m = url.match(
      /^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/thumb\/.+\/([^\/]+\.(?:jpg|jpeg|png|webp|gif|svg))$/i
    );
    if (!m) return url;

    const filename = m[1];
    return `${url}/${width}px-${filename}`;
  }

  // Cache page->thumbnail lookups so you don't spam Wikipedia
  const _wikiPortraitCache = new Map();

  // Called by <img onerror="window.handlePortraitError(this)">
window.handlePortraitError = async function (imgEl) {
  try {
    if (!imgEl) return;
    if (imgEl.dataset.portraitTried === "1") return;
    imgEl.dataset.portraitTried = "1";

    const raw = imgEl.dataset.wikititle;
    const title = cleanWikiTitle(raw);
    if (!title) {
      showPortraitPlaceholder(imgEl);
      return;
    }

    async function fetchThumb(t) {
      if (_wikiPortraitCache.has(t)) return _wikiPortraitCache.get(t);

      const endpoint = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(t)}`;
      const res = await fetch(endpoint, { headers: { accept: "application/json" } });
      if (!res.ok) {
        _wikiPortraitCache.set(t, null);
        return null;
      }
      const data = await res.json();
      const url = data?.thumbnail?.source || data?.originalimage?.source || null;
      _wikiPortraitCache.set(t, url);
      return url;
    }

    // Attempt 1: cleaned title
    let url = await fetchThumb(title);

    // Attempt 2 (fallback): remove common suffix punctuation edge case like "Jr."
    // If you had "Stanley_Blumenfeld_Jr." somewhere, attempt "Stanley_Blumenfeld_Jr"
    if (!url && /_Jr_?$/.test(title)) {
      url = await fetchThumb(title.replace(/_Jr_?$/, "_Jr"));
    }

    if (url) {
      imgEl.src = url;
    } else {
      showPortraitPlaceholder(imgEl);
    }
  } catch {
    showPortraitPlaceholder(imgEl);
  }
};

function showPortraitPlaceholder(imgEl) {
  const placeholder = document.createElement('div');
  placeholder.style.width = '40px';
  placeholder.style.height = '50px';
  placeholder.style.background = '#f5f5f5';
  placeholder.style.border = '1px solid #ddd';
  placeholder.style.borderRadius = '3px';
  placeholder.style.display = 'flex';
  placeholder.style.alignItems = 'center';
  placeholder.style.justifyContent = 'center';
  placeholder.style.fontSize = '8px';
  placeholder.style.color = '#999';
  placeholder.style.textAlign = 'center';
  placeholder.textContent = 'No Photo';
  imgEl.parentNode.replaceChild(placeholder, imgEl);
}


  // Prefer Wikipedia when the article has been verified against its API.
  // Otherwise open Wikipedia search, not an invented biography URL.
  function judgeProfileUrl(j) {
    if (j.wikipedia_url_verified && /^https:\/\/en\.wikipedia\.org\/wiki\//.test(j.wikipedia_url_verified)) {
      return j.wikipedia_url_verified;
    }
    return 'https://en.wikipedia.org/w/index.php?search=' + encodeURIComponent(j.name || 'federal judge');
  }

  function portraitHtml(j) {
    const safeTitle = cleanWikiTitle(j.wiki_title || j.name);
    const initial = j.image_url ? fixCommonsThumbUrl(j.image_url, 250) : null;
    const fjcUrl = j.fjc_nid ? 'https://www.fjc.gov/node/' + encodeURIComponent(j.fjc_nid) : null;
    const titleAttr = safeTitle.replace(/"/g, '&quot;');
    const portrait = initial
      ? `<img src="${String(initial).replace(/"/g, '&quot;')}" width="40" height="50" style="object-fit:cover; border-radius:3px; border:1px solid #ddd;" data-wikititle="${titleAttr}" onerror="window.handlePortraitError(this)" loading="lazy" alt="Portrait of ${String(j.name || 'judge').replace(/"/g, '&quot;')}">`
      : j.wikipedia_url_verified
        ? `<img src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" width="40" height="50" style="object-fit:cover;border-radius:3px;border:1px solid #ddd" data-wikititle="${titleAttr}" loading="lazy" alt="Portrait of ${String(j.name || 'judge').replace(/"/g, '&quot;')}" onload="if(!this.dataset.portraitTried) window.handlePortraitError(this)">`
        : '<span style="width:40px;height:50px;background:#f5f5f5;border:1px solid #ddd;border-radius:3px;display:flex;align-items:center;justify-content:center;font-size:8px;color:#777;text-align:center;">No Photo</span>';
    return fjcUrl
      ? `<a href="${fjcUrl}" target="_blank" rel="noopener noreferrer" title="Official FJC biography of ${String(j.name || '').replace(/"/g, '&quot;')}" aria-label="FJC biography of ${String(j.name || '').replace(/"/g, '&quot;')}" style="display:inline-block;">${portrait}</a>`
      : portrait;
  }

  function presidentPortraitHtml(j) {
    let key = j.appointed_by;
    if (key === "Donald J. Trump" || key === "Donald Trump") {
      const year = j.assumed_office ? parseInt(j.assumed_office.split('-')[0]) : 0;
      if (year >= 2025) {
        key = "Donald J. Trump 2";
      }
    } else if (key === "George W. Bush") {
      const year = j.assumed_office ? parseInt(j.assumed_office.split('-')[0]) : 0;
      if (year >= 2005) {
        key = "George W. Bush 2";
      }
    } else if (key === "Barack Obama") {
      const year = j.assumed_office ? parseInt(j.assumed_office.split('-')[0]) : 0;
      if (year >= 2017) {  // Hypothetical second term
        key = "Barack Obama 2";
      }
    }
    const url = presidentPortraits[key];
    if (url) {
      return `<img src="${url}" alt="${j.appointed_by}" style="width:32px; height:40px; vertical-align:middle; margin-right:3px; border-radius:2px; object-fit:cover;" loading="lazy" onerror="this.style.display='none'">`;
    }
    return '';
  }

  function partyPortraitHtml(party) {
    const url = partyPortraits[party];
    if (url) {
      return `<img src="${url}" alt="${party}" style="width:16px; height:16px; vertical-align:middle; margin-left:3px;" loading="lazy" onerror="this.style.display='none'">`;
    }
    return '';
  }

  // --------------------------------------------------------------------------
  // Table sorting functionality
  // --------------------------------------------------------------------------

  let currentSortColumn = null;
  let currentSortDirection = 'asc';

  function sortJudges(judges, column) {
    if (!column) return judges;

    return [...judges].sort((a, b) => {
      let aVal, bVal;

      switch (column) {
        case 'name':
          aVal = a.name.toLowerCase();
          bVal = b.name.toLowerCase();
          break;
        case 'party':
          aVal = (a.appointed_by || '').toLowerCase();
          bVal = (b.appointed_by || '').toLowerCase();
          break;
        case 'education':
          aVal = (a.education || '').toLowerCase();
          bVal = (b.education || '').toLowerCase();
          break;
        default:
          return 0;
      }

      if (aVal < bVal) return currentSortDirection === 'asc' ? -1 : 1;
      if (aVal > bVal) return currentSortDirection === 'asc' ? 1 : -1;
      return 0;
    });
  }

  function createSortableHeader(text, column) {
    return `<th style="border: 1px solid #ccc; padding: 5px; cursor: pointer; user-select: none;" onclick="sortTable('${column}')">${text}</th>`;
  }

  window.sortTable = function(column) {
    if (currentSortColumn === column) {
      currentSortDirection = currentSortDirection === 'asc' ? 'desc' : 'asc';
    } else {
      currentSortColumn = column;
      currentSortDirection = 'asc';
    }

    // Update the table headers to show the sort arrows
    updateTableHeaders();

    // Sort the table rows in place
    const table = document.querySelector('#judge-popup-content table');
    if (table) {
      const tbody = table.querySelector('tbody') || table;
      const rows = Array.from(tbody.querySelectorAll('tr')).slice(1); // Skip header row

      rows.sort((a, b) => {
        let aVal, bVal;

        if (column === 'name') {
          // Extract name from the second cell (index 1)
          aVal = a.cells[1].textContent.toLowerCase();
          bVal = b.cells[1].textContent.toLowerCase();
        } else if (column === 'party') {
          // Extract party from the third cell (index 2)
          aVal = a.cells[2].textContent.toLowerCase();
          bVal = b.cells[2].textContent.toLowerCase();
        } else {
          return 0;
        }

        if (aVal < bVal) return currentSortDirection === 'asc' ? -1 : 1;
        if (aVal > bVal) return currentSortDirection === 'asc' ? 1 : -1;
        return 0;
      });

      // Re-append the sorted rows
      rows.forEach(row => tbody.appendChild(row));
    }
  };

  function updateTableHeaders() {
    const headers = document.querySelectorAll('#judge-popup-content th');
    headers.forEach((header, index) => {
      const text = header.textContent.replace(/[↑↓]/g, '').trim();
      let arrow = '';
      if ((index === 1 && currentSortColumn === 'name') ||
          (index === 2 && currentSortColumn === 'party')) {
        arrow = currentSortDirection === 'asc' ? ' ↑' : ' ↓';
      }
      header.innerHTML = text + arrow;
    });
  }

  // --------------------------------------------------------------------------
  // Create maps
  // --------------------------------------------------------------------------


  // Explicit attribution avoids third-party banners while retaining license credits.
  function addMapAttribution(map) {
    L.control.attribution({ prefix: '<a href="https://leafletjs.com/" target="_blank" rel="noopener">Leaflet</a>' })
      .addTo(map)
      .addAttribution('© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors');
  }

  const districtMap = L.map("districtMap", { worldCopyJump: false, minZoom: 2, maxZoom: 10, maxBounds: [[-90, -180], [90, 180]], attributionControl: false }).setView([39.3, -98.5], 4);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "© OpenStreetMap contributors"
  }).addTo(districtMap);

  const circuitMap = L.map("circuitMap", { worldCopyJump: false, minZoom: 2, maxZoom: 10, maxBounds: [[-90, -180], [90, 180]], attributionControl: false }).setView([39.3, -98.5], 4);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "© OpenStreetMap contributors"
  }).addTo(circuitMap);

  // SCOTUS map
  const scotusMap = L.map("scotusMap", { worldCopyJump: false, minZoom: 2, maxZoom: 10, maxBounds: [[-90, -180], [90, 180]], attributionControl: false }).setView([39.3, -98.5], 4);
  [districtMap, circuitMap, scotusMap].forEach(addMapAttribution);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "© OpenStreetMap contributors"
  }).addTo(scotusMap);

  var districtsGeoJSON, judges, jdcodeToCircuit, circuitColors, presidentParty, presidentPortraits, partyPortraits, schoolToJudges, schoolsList;

  // Historical rosters reuse the same modal, table and portrait rendering.
  window.fjcShowHistoricalRoster=function({title,date,records,kind,note}){
    const esc=v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    const matchById=new Map();
    for(const groups of [judges?.by_jdcode,judges?.by_circuit]){
      for(const group of Object.values(groups||{})){
        for(const j of [...(group.judges||[]),...(group.senior_judges||[])]){
          if(j.fjc_nid)matchById.set(String(j.fjc_nid),j);
        }
      }
    }
    function table(list){
      if(!list.length)return '<p>No FJC judicial-service records for this section on this date.</p>';
      let html='<table style="border-collapse:collapse;width:100%"><tr>'+createSortableHeader('Portrait','')+createSortableHeader('Name','name')+createSortableHeader('Appointed By','party')+createSortableHeader('Education','education')+'</tr>';
      for(const r of [...list].sort((a,b)=>a.name.localeCompare(b.name))){
        const bio=matchById.get(String(r.nid))||{};
        const assigned=/^None \(/i.test(r.president||'');
        const prior=assigned?(window.fjcHistoricalRecords||[]).filter(x=>x.nid===r.nid&&x.start<r.start&&x.president&&!/^None \(/i.test(x.president)).sort((a,b)=>b.start.localeCompare(a.start))[0]:null;
        const j={...bio,name:r.name,fjc_nid:r.nid,appointed_by:prior?.president||r.president||'',assumed_office:prior?.start||r.start};
        const education=(r.education||[]).filter(x=>x.school).map(x=>'<div>'+esc(x.school)+(x.degree?' — '+esc(x.degree):'')+(x.year?' ('+esc(x.year)+')':'')+'</div>').join('');
        const career=(r.professional_career||[]).filter(Boolean);
        const careerHtml=career.length?'<details style="margin-top:6px"><summary>Professional career ('+career.length+')</summary><ul>'+career.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></details>':'';
        const appointment=assigned?'<div>'+esc(r.president)+'</div>'+(prior?'<small>Previous appointment: '+esc(prior.president)+' ('+esc(prior.start)+')</small>':''):esc(j.appointed_by||'Not yet available');
        const link=r.nid?'https://www.fjc.gov/node/'+encodeURIComponent(r.nid):judgeProfileUrl(j);
        const party=presidentParty?.[j.appointed_by]||'';
        const images=presidentPortraits&&partyPortraits?'<div style="display:flex;align-items:center;justify-content:center">'+presidentPortraitHtml(j)+partyPortraitHtml(party)+'</div>':'';
        const service='<small>'+esc(r.start)+' – '+esc(r.end||'present')+'</small>';
        html+='<tr><td style="border:1px solid #ccc;padding:5px">'+portraitHtml(j)+'</td><td style="border:1px solid #ccc;padding:5px"><a target="_blank" rel="noopener noreferrer" href="'+esc(link)+'">'+esc(r.name)+'</a><div>'+service+'</div></td><td style="border:1px solid #ccc;padding:5px">'+appointment+(party?' ('+esc(party)+')':'')+images+'</td><td style="border:1px solid #ccc;padding:5px">'+(education||bio.education||'<span style="color:#777">Not yet available</span>')+careerHtml+'</td></tr>';
      }
      return html+'</table>';
    }
    const active=records.filter(r=>!r.senior||r.senior>date),senior=records.filter(r=>r.senior&&r.senior<=date);
    showJudgePopup('<h2>'+esc(title)+'</h2><p>Serving on '+esc(date)+'</p><p><small>Education and career entries are lifetime FJC biographical records and may include later activities.</small></p>'+
      (note?'<p>'+esc(note)+'</p>':'')+
      '<section class="judge-roster-section"><h3>'+(kind==='scotus'?'Sitting Justices':'Active Judges')+'</h3>'+table(active)+'</section>'+
      '<section class="judge-roster-section"><h3>'+(kind==='scotus'?'Senior / Retired Justices':'Senior Judges')+'</h3>'+table(senior)+'</section>');
  };

  // The shared timeline controller owns tab visibility and preserves each map's viewport.
  window.fjcMapViews=Object.assign(window.fjcMapViews||{},{
    districts:districtMap,circuits:circuitMap,scotus:scotusMap
  });
  window.addEventListener('fjc-timeline-view',hideJudgePopup);

  let recentConfirmations = [];

  try {
    const [usRes, judgesRes] = await Promise.all([fetch("us.json?" + Date.now()), fetch("judgesFJC2.json?" + Date.now())]);
    const us = await usRes.json();
    judges = await judgesRes.json();
    // Optional Senate-confirmation feed; an unavailable feed must never block the map.
    try {
      const confirmationResponse = await fetch("recent-confirmations.json?" + Date.now());
      if (confirmationResponse.ok) {
        const confirmationData = await confirmationResponse.json();
        recentConfirmations = Array.isArray(confirmationData.entries) ? confirmationData.entries : [];
      }
    } catch (error) {
      console.warn("Recent Senate confirmations unavailable", error);
    }

    console.log('by_circuit keys:', Object.keys(judges.by_circuit || {}));

    // msg.textContent = `✅ Loaded us.json + judgesFJC2.json (updated: ${judges.last_updated_utc})`;

    try { districtsGeoJSON = topojson.feature(us, us.objects.districts); } catch (e) { console.error("TopoJSON error:", e); districtsGeoJSON = {type: "FeatureCollection", features: []}; }
    if (districtsGeoJSON && districtsGeoJSON.features) {
      districtsGeoJSON.features = districtsGeoJSON.features.filter(feature => !hasNaN(feature));
    }
    districtsGeoJSON.features.push({
  "type": "Feature",
  "properties": { "jdcode": 91, "state": "GU", "name": "Guam" },
  "geometry": {
    "type": "Polygon",
    "coordinates": [[[
      144.619, 13.182],
      [144.65, 13.2],
      [144.8, 13.25],
      [144.956, 13.3],
      [144.956, 13.444],
      [144.9, 13.5],
      [144.8, 13.6],
      [144.7, 13.706],
      [144.619, 13.706],
      [144.619, 13.182]
    ]]
  }
});
    districtsGeoJSON.features.push({
  "type": "Feature",
  "properties": { "jdcode": 92, "state": "MP", "name": "Northern Mariana Islands" },
  "geometry": {
    "type": "Polygon",
    "coordinates": [[[
      145.0, 14.0],
      [145.2, 14.2],
      [145.6, 15.0],
      [145.8, 15.3],
      [145.8, 20.5],
      [145.6, 20.0],
      [145.0, 14.0]
    ]]
  }
});
    districtsGeoJSON.features.push({
  "type": "Feature",
  "properties": { "jdcode": 93, "state": "PR", "name": "Puerto Rico" },
  "geometry": {
    "type": "Polygon",
    "coordinates": [[[
      -67.3, 17.9],
      [-65.2, 17.9],
      [-65.2, 18.5],
      [-67.3, 18.5],
      [-67.3, 17.9]
    ]]
  }
});
    districtsGeoJSON.features.push({
  "type": "Feature",
  "properties": { "jdcode": 94, "state": "VI", "name": "Virgin Islands" },
  "geometry": {
    "type": "Polygon",
    "coordinates": [[[
      -65.0, 17.6],
      [-64.5, 17.6],
      [-64.5, 18.4],
      [-65.0, 18.4],
      [-65.0, 17.6]
    ]]
  }
});
    jdcodeToCircuit = {
      0:12,1:11,2:11,3:11,4:9,5:9,6:8,7:8,8:9,9:9,10:9,11:9,12:10,13:2,14:3,15:11,16:11,17:11,18:11,19:11,20:11,21:11,22:9,23:9,24:7,25:7,26:7,27:7,28:7,29:8,30:8,31:10,32:6,33:6,34:5,35:5,36:5,37:1,38:4,39:1,40:6,41:6,42:8,43:5,44:5,45:8,46:8,47:9,48:8,49:9,50:1,51:3,52:10,53:2,54:2,55:2,56:2,57:4,58:4,59:4,60:8,61:6,62:6,63:10,64:10,65:10,66:9,67:3,68:3,69:3,70:1,71:4,72:8,73:6,74:6,75:6,76:5,77:5,78:5,79:5,80:10,81:2,82:4,83:4,84:9,85:9,86:4,87:4,88:7,89:7,90:10
    };

    // Add territories to circuits
    jdcodeToCircuit[91] = 9; // Guam to 9th Circuit
    jdcodeToCircuit[92] = 9; // Northern Mariana Islands to 9th Circuit
    jdcodeToCircuit[93] = 1; // Puerto Rico to 1st Circuit
    jdcodeToCircuit[94] = 3; // US Virgin Islands to 3rd Circuit

    circuitColors = window.fjcCourtColors;

    presidentParty = {
      "Biden": "Democrat",
      "Joe Biden": "Democrat",
      "Joseph R. Biden": "Democrat",
      "Trump": "Republican",
      "Donald Trump": "Republican",
      "Donald J. Trump": "Republican",
      "Obama": "Democrat",
      "Barack Obama": "Democrat",
      "Bush": "Republican",
      "George W. Bush": "Republican",
      "Clinton": "Democrat",
      "Bill Clinton": "Democrat",
      "William J. Clinton": "Democrat",
      "Bush Sr.": "Republican",
      "George H.W. Bush": "Republican",
      "Bush, Sr.": "Republican",
      "H.W. Bush": "Republican",
      "George H.W. Bush": "Republican",
      "Reagan": "Republican",
      "Ronald Reagan": "Republican",
      "Reagan": "Republican",
      "Jimmy Carter": "Democrat",
      "Carter": "Democrat",

      "Ford": "Republican",
      "Nixon": "Republican",
      "Johnson": "Democrat",
      "Kennedy": "Democrat",
      "Eisenhower": "Republican",
      "Truman": "D",
      "Roosevelt": "D",
      "Hoover": "R",
      "Coolidge": "R",
      "Harding": "R",
      "Wilson": "D",
      "Taft": "R",
      "Theodore Roosevelt": "R",
      "McKinley": "R",
      "Cleveland": "D",
      "Harrison": "R",
      "Arthur": "R",
      "Garfield": "R",
      "Hayes": "R",
      "Grant": "R",
      "Lincoln": "R",
      "Buchanan": "D",
      "Pierce": "D",
      "Fillmore": "W",
      "Taylor": "W",
      "Polk": "D",
      "Tyler": "W",
      "Van Buren": "D",
      "Jackson": "D",
      "Adams": "N-R",
      "Monroe": "D-R",
      "Madison": "D-R",
      "Jefferson": "D-R",
      "Washington": "I"
    };

    presidentPortraits = {
      "Joseph R. Biden": "46-joe-biden.png",
      "Joe Biden": "46-joe-biden.png",
      "Donald J. Trump": "trump1.png",
      "Donald Trump": "trump1.png",
      "Donald J. Trump 2": "trump2.png",
      "Barack Obama": "obama1.jpg",
      "George W. Bush": "bush1.jpeg",
      "George W. Bush 2": "bush2.jpg",  // Same for now, or find different
      "Barack Obama 2": "obama2.webp",
      "William J. Clinton": "Bill_Clinton.jpg",
      "Bill Clinton": "Bill_Clinton.jpg",
      "George H.W. Bush": "George_H._W._Bush_presidential_portrait_(cropped_5).jpg",
      "George H. W. Bush": "George_H._W._Bush_presidential_portrait_(cropped_5).jpg",
      "Ronald Reagan": "Official_Portrait_of_President_Reagan_1981.jpg",
      "Jimmy Carter": "JimmyCarterPortrait2.jpg",
      "Gerald Ford": "Gerald_Ford_presidential_portrait_(cropped).jpg",
      "Richard Nixon": "Richard_Nixon_1.jpg",
      "Lyndon B. Johnson": "https://upload.wikimedia.org/wikipedia/commons/thumb/c/c3/37_Lyndon_Johnson.jpg/128px-37_Lyndon_Johnson.jpg",
      "John F. Kennedy": "https://upload.wikimedia.org/wikipedia/commons/thumb/c/c3/John_F._Kennedy%2C_White_House_color_photo_portrait.jpg/128px-John_F._Kennedy%2C_White_House_color_photo_portrait.jpg",
      "Dwight D. Eisenhower": "https://upload.wikimedia.org/wikipedia/commons/thumb/6/63/Dwight_D._Eisenhower%2C_official_photo_portrait%2C_May_29%2C_1959.jpg/128px-Dwight_D._Eisenhower%2C_official_photo_portrait%2C_May_29%2C_1959.jpg",
      "Harry S. Truman": "https://upload.wikimedia.org/wikipedia/commons/thumb/1/1f/Harry_S._Truman%2C_c._1947_%28cropped%29.jpg/128px-Harry_S._Truman%2C_c._1947_%28cropped%29.jpg",
      "Franklin D. Roosevelt": "https://upload.wikimedia.org/wikipedia/commons/thumb/4/42/FDR_1944_Color_Portrait.jpg/128px-FDR_1944_Color_Portrait.jpg",
      "Herbert Hoover": "https://upload.wikimedia.org/wikipedia/commons/thumb/5/57/President_Hoover_portrait.jpg/128px-President_Hoover_portrait.jpg",
      "Calvin Coolidge": "https://upload.wikimedia.org/wikipedia/commons/thumb/4/4e/Calvin_Coolidge_cph.3g10777.jpg/128px-Calvin_Coolidge_cph.3g10777.jpg",
      "Warren G. Harding": "https://upload.wikimedia.org/wikipedia/commons/thumb/c/c4/Warren_G._Harding.jpg/128px-Warren_G._Harding.jpg",
      "Woodrow Wilson": "https://upload.wikimedia.org/wikipedia/commons/thumb/1/1b/Woodrow_Wilson_portrait.jpg/128px-Woodrow_Wilson_portrait.jpg",
      "William Howard Taft": "https://upload.wikimedia.org/wikipedia/commons/thumb/6/6c/William_Howard_Taft_portrait.jpg/128px-William_Howard_Taft_portrait.jpg",
      "Theodore Roosevelt": "https://upload.wikimedia.org/wikipedia/commons/thumb/5/5c/Theodore_Roosevelt_by_John_Singer_Sargent%2C_1903.jpg/128px-Theodore_Roosevelt_by_John_Singer_Sargent%2C_1903.jpg",
      "William McKinley": "https://upload.wikimedia.org/wikipedia/commons/thumb/6/6c/President_William_McKinley_portrait.jpg/128px-President_William_McKinley_portrait.jpg",
      "Grover Cleveland": "https://upload.wikimedia.org/wikipedia/commons/thumb/8/8f/Grover_Cleveland_-_NARA_-_518139.jpg/128px-Grover_Cleveland_-_NARA_-_518139.jpg",
      "Benjamin Harrison": "https://upload.wikimedia.org/wikipedia/commons/thumb/f/f8/Benjamin_Harrison%2C_head_and_shoulders_bw_photo%2C_1896.jpg/128px-Benjamin_Harrison%2C_head_and_shoulders_bw_photo%2C_1896.jpg",
      "Chester A. Arthur": "https://upload.wikimedia.org/wikipedia/commons/thumb/3/3c/Chester_A._Arthur.jpg/128px-Chester_A._Arthur.jpg",
      "James A. Garfield": "https://upload.wikimedia.org/wikipedia/commons/thumb/1/14/James_A._Garfield%2C_photo_portrait_seated.jpg/128px-James_A._Garfield%2C_photo_portrait_seated.jpg",
      "Rutherford B. Hayes": "https://upload.wikimedia.org/wikipedia/commons/thumb/5/50/Rutherford_Hayes.jpg/128px-Rutherford_Hayes.jpg",
      "Ulysses S. Grant": "https://upload.wikimedia.org/wikipedia/commons/thumb/8/8e/Ulysses_S._Grant_by_Brady%2C_1870-1880.jpg/128px-Ulysses_S._Grant_by_Brady%2C_1870-1880.jpg",
      "Abraham Lincoln": "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Abraham_Lincoln_O-77_matte_collodion_print.jpg/128px-Abraham_Lincoln_O-77_matte_collodion_print.jpg",
      "James Buchanan": "https://upload.wikimedia.org/wikipedia/commons/thumb/f/fd/James_Buchanan.jpg/128px-James_Buchanan.jpg",
      "Franklin Pierce": "https://upload.wikimedia.org/wikipedia/commons/thumb/8/85/Mathew_Brady_-_Franklin_Pierce_-_alternate_crop.jpg/128px-Mathew_Brady_-_Franklin_Pierce_-_alternate_crop.jpg",
      "Millard Fillmore": "https://upload.wikimedia.org/wikipedia/commons/thumb/4/40/Millard_Fillmore.jpg/128px-Millard_Fillmore.jpg",
      "Zachary Taylor": "https://upload.wikimedia.org/wikipedia/commons/thumb/5/51/Zachary_Taylor_restored_and_cropped.jpg/128px-Zachary_Taylor_restored_and_cropped.jpg",
      "James K. Polk": "https://upload.wikimedia.org/wikipedia/commons/thumb/5/5e/JKP.jpg/128px-JKP.jpg",
      "John Tyler": "https://upload.wikimedia.org/wikipedia/commons/thumb/4/4b/John_Tyler.jpg/128px-John_Tyler.jpg",
      "Martin Van Buren": "https://upload.wikimedia.org/wikipedia/commons/thumb/8/8b/Martin_Van_Buren.jpg/128px-Martin_Van_Buren.jpg",
      "William Henry Harrison": "https://upload.wikimedia.org/wikipedia/commons/thumb/5/5f/William_Henry_Harrison_by_James_Reid_Lambdin%2C_1835.jpg/128px-William_Henry_Harrison_by_James_Reid_Lambdin%2C_1835.jpg",
      "John Quincy Adams": "https://upload.wikimedia.org/wikipedia/commons/thumb/4/4b/John_Quincy_Adams.jpg/128px-John_Quincy_Adams.jpg",
      "James Monroe": "https://upload.wikimedia.org/wikipedia/commons/thumb/d/d4/James_Monroe_White_House_portrait.jpg/128px-James_Monroe_White_House_portrait.jpg",
      "James Madison": "https://upload.wikimedia.org/wikipedia/commons/thumb/1/1d/James_Madison.jpg/128px-James_Madison.jpg",
      "Thomas Jefferson": "https://upload.wikimedia.org/wikipedia/commons/thumb/4/46/T_Jefferson_by_Charles_Willson_Peale_1791_2.jpg/128px-T_Jefferson_by_Charles_Willson_Peale_1791_2.jpg",
      "George Washington": "https://upload.wikimedia.org/wikipedia/commons/thumb/b/b6/Gilbert_Stuart_Williamstown_Portrait_of_George_Washington.jpg/128px-Gilbert_Stuart_Williamstown_Portrait_of_George_Washington.jpg"
    };

    partyPortraits = {
      "Democrat": "https://upload.wikimedia.org/wikipedia/commons/thumb/0/02/DemocraticLogo.svg/50px-DemocraticLogo.svg.png",
      "Republican": "https://upload.wikimedia.org/wikipedia/commons/thumb/9/9b/Republicanlogo.svg/50px-Republicanlogo.svg.png",
      "D": "https://upload.wikimedia.org/wikipedia/commons/thumb/0/02/DemocraticLogo.svg/50px-DemocraticLogo.svg.png",
      "R": "https://upload.wikimedia.org/wikipedia/commons/thumb/9/9b/Republicanlogo.svg/50px-Republicanlogo.svg.png"
    };

    // FJC full-name values and historic aliases, not guesses based on surname.
    // Party reference: https://bowdoin.libguides.com/president/president_terms
    Object.assign(presidentParty,{
      "George Washington":"Independent","John Adams":"Federalist","Thomas Jefferson":"Democratic-Republican","James Madison":"Democratic-Republican","James Monroe":"Democratic-Republican","John Quincy Adams":"Democratic-Republican / National Republican",
      "Andrew Jackson":"Democrat","Martin Van Buren":"Democrat","William Henry Harrison":"Whig","John Tyler":"Whig / Independent","James K. Polk":"Democrat","Zachary Taylor":"Whig","Millard Fillmore":"Whig",
      "Franklin Pierce":"Democrat","James Buchanan":"Democrat","Abraham Lincoln":"Republican","Andrew Johnson":"Democrat / National Union","Ulysses Grant":"Republican","Rutherford B. Hayes":"Republican","James A. Garfield":"Republican","Chester A. Arthur":"Republican",
      "Grover Cleveland":"Democrat","Benjamin Harrison":"Republican","William McKinley":"Republican","Theodore Roosevelt":"Republican","William H. Taft":"Republican","William Howard Taft":"Republican","Woodrow Wilson":"Democrat","Warren G. Harding":"Republican","Calvin Coolidge":"Republican","Herbert Hoover":"Republican",
      "Franklin D. Roosevelt":"Democrat","Harry S Truman":"Democrat","Harry S. Truman":"Democrat","Dwight D. Eisenhower":"Republican","John F. Kennedy":"Democrat","Lyndon B. Johnson":"Democrat","Richard M. Nixon":"Republican","Richard Nixon":"Republican","Gerald Ford":"Republican","William J. Clinton":"Democrat"
    });
    const commonPortrait=filename=>"https://commons.wikimedia.org/wiki/Special:FilePath/"+encodeURIComponent(filename)+"?width=128";
    Object.assign(presidentPortraits,{
      "Richard M. Nixon":presidentPortraits["Richard Nixon"],"Harry S Truman":presidentPortraits["Harry S. Truman"],"Ulysses Grant":presidentPortraits["Ulysses S. Grant"],"William H. Taft":presidentPortraits["William Howard Taft"],
      "John Adams":commonPortrait("Official Presidential portrait of John Adams (by John Trumbull, circa 1792).jpg"),
      "Andrew Jackson":commonPortrait("Andrew Jackson National Gallery of Art Portrait (3x4 close cropped).jpg"),
      "Andrew Johnson":commonPortrait("Andrew Johnson photo portrait head and shoulders, c1870-1880-Edit1.jpg")
    });

    // Academic search is intentionally isolated: failures cannot stop map loading.
    try {
      const institutionIndex = new Map();
      const escapeSchool = v => String(v ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;')
        .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
      const schoolInput = document.getElementById('schoolInput');
      const suggestions = document.getElementById('suggestions');
      const searchBtn = document.getElementById('searchBtn');
      const clearBtn = document.getElementById('clearBtn');
      const careerRole = /\b(professor|lecturer|instructor|faculty|teaching fellow|adjunct|visiting scholar|dean of|law school dean)\b/i;
      function careerAppointments(j) {
        if (Array.isArray(j.academic_appointments)) return j.academic_appointments;
        return (j.professional_career || []).flatMap(v => String(v).split(/;\s*/))
          .filter(v => careerRole.test(v)).map(v => ({description:v.trim()}));
      }
      function institutionName(description) {
        // Do not infer employment from degrees; accept only explicitly academic career entries.
        const patterns = [
          /\bUniversity of [A-Za-zÀ-ž&.' -]+/i,
          /\b[A-Za-zÀ-ž&.' -]+? University\b/i,
          /\b[A-Za-zÀ-ž&.' -]+? (?:Law School|School of Law|College of Law)\b/i
        ];
        for (const pattern of patterns) {
          const match = description.match(pattern);
          if (match) {
            let name = match[0].replace(/^(?:at|of|the|and|for|with|professor at|lecturer at)\s+/i,'').trim();
            name = name.replace(/\s+(?:from|through|to|and|at|of)\s*$/i,'').trim();
            if (name.length > 4) return name;
          }
        }
        return '';
      }
      function addInstitution(name, j, court, connection) {
        if (typeof name !== 'string' || !name.trim()) return;
        name = name.trim();
        if (!institutionIndex.has(name)) institutionIndex.set(name, new Map());
        const id = String(j.fjc_nid || j.name) + ':' + court;
        const records = institutionIndex.get(name);
        if (!records.has(id)) records.set(id,{judge:j,court,connections:[]});
        const list = records.get(id).connections;
        if (!list.some(c=>c.type===connection.type && c.description===connection.description))
          list.push(connection);
      }
      const visited = new Set();
      for (const [kind, groups] of [['district',judges.by_jdcode || {}],['circuit',judges.by_circuit || {}]]) {
        for (const [key, entry] of Object.entries(groups)) {
          const court = entry.district_name || (kind === 'district' ? 'District ' : 'Circuit ') + key;
          for (const j of [...(entry.judges || []),...(entry.senior_judges || [])]) {
            const identity = String(j.fjc_nid || j.name) + ':' + kind + ':' + key;
            if (visited.has(identity)) continue;
            visited.add(identity);
            for (const item of j.education_items || [])
              addInstitution(item.school,j,court,{type:'degree',description:(item.degree || '')+'|'+(item.year || ''),item});
            for (const item of careerAppointments(j)) {
              const description = String(item.description || '').trim();
              if (!description) continue;
              addInstitution(item.institution || institutionName(description) || description,j,court,
                {type:'faculty',description,item});
            }
          }
        }
      }
      const institutions = [...institutionIndex.keys()].sort();
      let historicIndex=null,historicIndexSource=null;
      function historyInstitutions(){
        const records=window.fjcHistoricalRecords||[];
        if(historicIndexSource===records&&historicIndex)return historicIndex;
        historicIndexSource=records;
        historicIndex=new Map();
        const people=new Map();
        for(const r of records){
          if(!people.has(r.nid))people.set(r.nid,{judge:{name:r.name,fjc_nid:r.nid},services:[],education:r.education||[],career:r.professional_career||[]});
          people.get(r.nid).services.push(r);
        }
        function add(name,person,connection){
          if(!name||!name.trim())return;
          name=name.trim();
          if(!historicIndex.has(name))historicIndex.set(name,new Map());
          const byId=historicIndex.get(name);
          const id=person.judge.fjc_nid;
          if(!byId.has(id))byId.set(id,{...person,connections:[]});
          const connections=byId.get(id).connections;
          if(!connections.some(c=>c.type===connection.type&&c.description===connection.description))connections.push(connection);
        }
        for(const person of people.values()){
          for(const item of person.education)add(item.school,person,{type:"degree",description:(item.degree||"")+"|"+(item.year||""),item});
          for(const item of careerAppointments({professional_career:person.career})){
            const description=item.description||"";
            add(institutionName(description)||description,person,{type:"faculty",description,item});
          }
        }
        return historicIndex;
      }
      const historyDate=()=>{const input=document.getElementById('historyDate');return input&&input.value!==input.max?input.value:null;};
      function historicMatches(query,date){
        const found=new Map();
        for(const [name,people] of historyInstitutions()){
          if(!name.toLowerCase().includes(query.toLowerCase()))continue;
          for(const [id,record] of people){
            const services=record.services.filter(r=>r.start<=date&&(!r.end||date<r.end));
            if(!services.length)continue;
            if(!found.has(id))found.set(id,{...record,court:[...new Set(services.map(r=>r.court))].join("; "),connections:[]});
            for(const c of record.connections)if(!found.get(id).connections.some(x=>x.type===c.type&&x.description===c.description))found.get(id).connections.push(c);
          }
        }
        return [...found.values()].sort((a,b)=>a.judge.name.localeCompare(b.judge.name));
      }
      function matches(query) {
        const found = new Map();
        for (const [name, records] of institutionIndex) {
          if (!name.toLowerCase().includes(query.toLowerCase())) continue;
          for (const [id, record] of records) {
            if (!found.has(id)) found.set(id,{...record,connections:[]});
            for (const c of record.connections)
              if (!found.get(id).connections.some(x=>x.type===c.type && x.description===c.description))
                found.get(id).connections.push(c);
          }
        }
        return [...found.values()].sort((a,b)=>a.judge.name.localeCompare(b.judge.name));
      }
      schoolInput.addEventListener('input', () => {
        const query = schoolInput.value.trim().toLowerCase();
        suggestions.replaceChildren();
        if (query.length < 2) { suggestions.style.display='none'; return; }
        const names=historyDate()?[...historyInstitutions().keys()].sort():institutions;
        for (const name of names.filter(n=>n.toLowerCase().includes(query)).slice(0,10)) {
          const div = document.createElement('div');
          div.textContent=name;
          div.style.cssText='padding:5px;cursor:pointer';
          div.addEventListener('click',()=>{schoolInput.value=name;suggestions.style.display='none';});
          suggestions.appendChild(div);
        }
        suggestions.style.display = suggestions.childElementCount ? 'block' : 'none';
      });
      clearBtn.addEventListener('click',()=>{schoolInput.value='';suggestions.style.display='none';});
      searchBtn.addEventListener('click',async()=>{
        const query=schoolInput.value.trim();
        if (!query) return;
        let output='<h2>Academic connections: '+escapeSchool(query)+'</h2>';
        const date=historyDate();
        if(date&&window.fjcGetHistoryRecords)await window.fjcGetHistoryRecords();
        if(date!==historyDate())return;
        if(date)output+='<p>Judges serving on '+escapeSchool(date)+'. Lifetime FJC academic connections (may include later activities).</p>';
        const results=date?historicMatches(query,date):matches(query);
        if (!results.length) {showJudgePopup(output+'<p>No judges found.</p>');return;}
        output+='<table style="border-collapse:collapse;width:100%"><tr><th>Portrait</th><th>Judge</th><th>Court</th><th>Degree or appointment (dates)</th></tr>';
        for (const record of results) {
          const j=record.judge;
          const descriptions=record.connections.map(c=>{
            if (c.type==='degree') return '<div><strong>Degree:</strong> '+escapeSchool(c.item.school||'')+' — '+escapeSchool(c.item.degree || 'Degree unspecified')+
              ' ('+escapeSchool(c.item.year || 'year not listed')+')</div>';
            const desc=c.description;
            return '<div><strong>Teaching / faculty:</strong> '+escapeSchool(desc)+
              (/\b(?:18|19|20)\d{2}\b/.test(desc)?'':' (dates not listed)')+'</div>';
          }).join('');
          output+='<tr><td>'+portraitHtml(j)+'</td><td><a target="_blank" rel="noopener noreferrer" href="'+
            escapeSchool(date&&j.fjc_nid?'https://www.fjc.gov/node/'+encodeURIComponent(j.fjc_nid):judgeProfileUrl(j))+'">'+escapeSchool(j.name)+'</a></td><td>'+
            escapeSchool(record.court)+'</td><td>'+descriptions+'</td></tr>';
        }
        showJudgePopup(output+'</table>');
      });
    } catch (academicSearchError) {
      console.error('Academic search unavailable; map remains usable:',academicSearchError);
    }

  }catch (e) {
    console.error(e);
    // msg.textContent = "❌ Failed to load us.json or judgesFJC2.json";
    alert("Could not load us.json or judgesFJC2.json. Make sure you are running via http://localhost:3000 (npx serve .).");
    return;
  }

  // --------------------------------------------------------------------------
  // Add layers after data is loaded
  // --------------------------------------------------------------------------
  if (districtsGeoJSON && judges && jdcodeToCircuit && circuitColors) {
    // Confirmed nominees are NOT listed among commissioned judges until the FJC records service.
    function confirmedAwaitingCommission(type, code) {
      const matches = recentConfirmations.filter(item =>
        item.court_type === type && String(item.court_code) === String(code));
      const group = type === 'district' ? judges.by_jdcode?.[code] : judges.by_circuit?.[code];
      const existing = [...(group?.judges || []), ...(group?.senior_judges || [])];
      const normalize = name => String(name || '').toLowerCase().replace(/[^a-z]/g, '');
      const pending = matches.filter(item => !existing.some(j =>
        normalize(j.name) === normalize(item.name) ||
        (normalize(j.name).startsWith(normalize(item.name)) &&
         normalize(item.name).length > 14)));
      if (!pending.length) return '';
      return '<section class="judge-roster-section"><h3>Senate confirmed — awaiting commission</h3>' +
        '<p><small>These nominees are not yet listed as sitting judges by the FJC.</small></p><ul>' +
        pending.map(item =>
          '<li><strong>' + item.name.replace(/&/g,'&amp;').replace(/</g,'&lt;') +
          '</strong> — confirmed ' + item.confirmed + '</li>').join('') +
        '</ul><p><small><a href="https://www.senate.gov/legislative/nom_confc.htm" target="_blank" rel="noopener noreferrer">U.S. Senate confirmation records</a></small></p></section>';
    }

    // Shared appellate roster renderer. Senior judges have a separate table.
    function appellateRosterTable(list) {
      const sorted = [...(list || [])].sort((a, b) => a.name.localeCompare(b.name));
      if (!sorted.length) return '<p>No judges found.</p>';
      let html = '<table style="border-collapse:collapse;width:100%;">';
      html += '<tr>' + createSortableHeader('Portrait', '') + createSortableHeader('Name', 'name') + createSortableHeader('Appointed By', 'party') + createSortableHeader('Education', 'education') + '</tr>';
      sorted.forEach(j => {
        const url = judgeProfileUrl(j);
        const img = portraitHtml(j);
        const nameLink = '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + j.name.replace(/`/g, "&#96;") + '</a>';
        const party = presidentParty[j.appointed_by] || '';
        html += `<tr><td style="border:1px solid #ccc;padding:5px;">${img}</td><td style="border:1px solid #ccc;padding:5px;">${nameLink}</td><td style="border:1px solid #ccc;padding:5px;"><div>${j.appointed_by || ''} (${party})</div><div style="display:flex;align-items:center;justify-content:center;margin-top:5px;">${presidentPortraitHtml(j)}<span style="margin-left:5px;">${partyPortraitHtml(party)}</span></div></td><td style="border:1px solid #ccc;padding:5px;">${j.education || ''}</td></tr>`;
      });
      return html + '</table>';
    }

    function appellateRoster(entry, activeTitle = 'Active Judges', seniorTitle = 'Senior Judges') {
      const active = [...(entry?.judges || []), ...(entry?.senior_judges || [])]
        .filter(j => String(j.status || '').toLowerCase() !== 'senior');
      const senior = [...(entry?.judges || []), ...(entry?.senior_judges || [])]
        .filter(j => String(j.status || '').toLowerCase() === 'senior');
      // Some historic records identify senior status only by roster placement.
      const seniorIds = new Set((entry?.senior_judges || []).map(j => String(j.fjc_nid || j.name)));
      const actualActive = active.filter(j => !seniorIds.has(String(j.fjc_nid || j.name)));
      const actualSenior = [...senior, ...active.filter(j => seniorIds.has(String(j.fjc_nid || j.name)))];
      return `<section class="judge-roster-section"><h3>${activeTitle}</h3>${appellateRosterTable(actualActive)}</section>` +
        `<section class="judge-roster-section"><h3>${seniorTitle}</h3>${appellateRosterTable(actualSenior)}</section>`;
    }

    // SCOTUS: separate active and retired/senior judicial rosters.
    const scotusLayer = L.geoJSON(districtsGeoJSON, {
      style: () => ({ fillColor: "#1e90ff", weight: 1, fillOpacity: 0.7 }),
      onEachFeature: (feature, layer) => {
        layer.on("click", () => {
          const entry = judges.by_circuit?.SCOTUS;
          showJudgePopup('<h2>Supreme Court of the United States</h2>' +
            appellateRoster(entry, 'Sitting Justices', 'Senior / Retired Justices'));
        });
      }
    }).addTo(scotusMap);
    scotusMap.fitBounds([[24.5, -125], [49.5, -66.5]], { padding: [12, 12] });

    const circuitLayer = L.geoJSON(districtsGeoJSON, {
      style: feature => {
        const circuit = jdcodeToCircuit[feature.properties.jdcode];
        return { fillColor: circuitColors.circuit(circuit), weight: 1, fillOpacity: 0.7 };
      },
      onEachFeature: (feature, layer) => {
        layer.on("click", () => {
          const props = feature.properties || {};
          const circuit = jdcodeToCircuit[props.jdcode];
          let content;
          if (String(circuit) === '12') {
            content = '<h2>District of Columbia Circuit</h2>' +
              appellateRoster(judges.by_circuit?.['12']) + confirmedAwaitingCommission('circuit','12') +
              '<h2>Federal Circuit</h2>' +
              appellateRoster(judges.by_circuit?.['13']) + confirmedAwaitingCommission('circuit','13');
          } else {
            content = `<h2>Circuit ${circuit}</h2>` + appellateRoster(judges.by_circuit?.[circuit]) + confirmedAwaitingCommission('circuit',circuit);
          }
          showJudgePopup(content);
        });
      }
    }).addTo(circuitMap);
    circuitMap.fitBounds([[24.5, -125], [49.5, -66.5]], { padding: [12, 12] });

    // District layer
    const districtLayer = L.geoJSON(districtsGeoJSON, {
      style: (feature) => {
        return { fillColor: circuitColors.district(feature.properties), weight: 1, fillOpacity: 0.7 };
      },
      onEachFeature: (feature, l) => {
        l.on("click", () => {
          const props = feature.properties || {};
          const jdcode = props.jdcode;
          const districtLabel = props.name || props.jdcode || "District";

          const entry = judges.by_jdcode?.[jdcode];
          const list = (entry?.judges || []).concat(entry?.senior_judges || []);
          const activeList = list.filter(j => !j.status || j.status.toLowerCase() === 'active');
          const seniorList = list.filter(j => j.status?.toLowerCase() === 'senior');
          const sortedActiveList = activeList.sort((a, b) => a.name.localeCompare(b.name));
          const sortedSeniorList = seniorList.sort((a, b) => a.name.localeCompare(b.name));

          let htmlList = "";
          if (sortedActiveList.length) {
            htmlList += '<h4>Active Judges</h4>';
            htmlList += '<table style="border-collapse: collapse; width: 100%;">';
            htmlList +=
              '<tr>' + createSortableHeader('Portrait', '') + createSortableHeader('Name', 'name') + createSortableHeader('Appointed By', 'party') + createSortableHeader('Education', 'education') + '</tr>';

            sortedActiveList.forEach((j) => {
              const safeTitle = cleanWikiTitle(j.wiki_title || j.name);
              const url = judgeProfileUrl(j);
              const img = portraitHtml(j);
              const nameLink = '<a href="' + url + '" target="_blank">' + j.name.replace(/`/g, "&#96;") + "</a>";
              const party = presidentParty[j.appointed_by] || "";
              htmlList += `<tr><td style="border: 1px solid #ccc; padding: 5px;">${img}</td><td style="border: 1px solid #ccc; padding: 5px;">${nameLink}</td><td style="border: 1px solid #ccc; padding: 5px;"><div>${j.appointed_by || ''} (${party})</div><div style="display: flex; align-items: center; justify-content: center; margin-top: 5px;">${presidentPortraitHtml(j)}<span style="margin-left: 5px;">${partyPortraitHtml(party)}</span></div></td><td style="border: 1px solid #ccc; padding: 5px;">${j.education || ''}</td></tr>`;
            });

            htmlList += "</table>";
          }

          if (sortedSeniorList.length) {
            htmlList += '<h4>Senior Judges</h4>';
            htmlList += '<table style="border-collapse: collapse; width: 100%;">';
            htmlList +=
              '<tr>' + createSortableHeader('Portrait', '') + createSortableHeader('Name', 'name') + createSortableHeader('Appointed By', 'party') + createSortableHeader('Education', 'education') + '</tr>';

            sortedSeniorList.forEach((j) => {
              const safeTitle = cleanWikiTitle(j.wiki_title || j.name);
              const url = judgeProfileUrl(j);
              const img = portraitHtml(j);
              const nameLink = '<a href="' + url + '" target="_blank">' + j.name.replace(/`/g, "&#96;") + "</a>";
              const party = presidentParty[j.appointed_by] || "";
              htmlList += `<tr><td style="border: 1px solid #ccc; padding: 5px;">${img}</td><td style="border: 1px solid #ccc; padding: 5px;">${nameLink}</td><td style="border: 1px solid #ccc; padding: 5px;"><div>${j.appointed_by || ''} (${party})</div><div style="display: flex; align-items: center; justify-content: center; margin-top: 5px;">${presidentPortraitHtml(j)}<span style="margin-left: 5px;">${partyPortraitHtml(party)}</span></div></td><td style="border: 1px solid #ccc; padding: 5px;">${j.education || ''}</td></tr>`;
            });

            htmlList += "</table>";
          } else {
            htmlList += '<h4>Senior Judges</h4><p>No senior judges.</p>';
          }

          if (!sortedActiveList.length && !sortedSeniorList.length) {
            htmlList = "<p>No judges found.</p>";
          }

          const districtWikiUrl = entry?.wikipedia_title ? `https://en.wikipedia.org/wiki/${encodeURIComponent(cleanWikiTitle(entry.wikipedia_title).replace(/ /g, "_"))}` : null;
          const districtTitle = districtWikiUrl ? `<a href="${districtWikiUrl}" target="_blank">${districtLabel}</a>` : districtLabel;

          showJudgePopup(`<h2>${districtTitle} [${jdcode}]</h2>${htmlList}${confirmedAwaitingCommission('district',jdcode)}`);
        });
      }
    }).addTo(districtMap);

    // Keep the initial view focused on the contiguous 48 states.
    districtMap.fitBounds([[24.5, -125], [49.5, -66.5]], { padding: [12, 12] });
  }

});
