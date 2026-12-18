/* Dated FJC background search. Matching evidence is retained, never guessed from names or photos. */
(()=>{
const norm=v=>String(v??"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim();
const term=(label,aliases,test,group)=>({label,aliases:[label,...aliases],test,group});
// Names match word prefixes in any order: John Marshall, Marshall John,
// John M., or just a surname. Apostrophes and periods are optional.
const nameNorm=v=>norm(String(v??"").replace(/[’'.]/g,""));
function nameMatch(query,name){
  const q=nameNorm(query).split(" ").filter(Boolean),parts=nameNorm(name).split(" ").filter(Boolean);
  return q.length>0&&q.every(word=>parts.some(part=>part.startsWith(word)));
}
const ev=(ok,text)=>ok?[text]:[];
const active=(r,d)=>r.start<=d&&(!r.end||d<r.end);
const names="Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming|District of Columbia|Puerto Rico|Guam|Virgin Islands|Northern Mariana Islands".split("|");
const codes="AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC PR GU VI MP".split(" ");
const states=new Map(names.map((n,i)=>[norm(n),codes[i]]));
function courtState(r){if(r.state)return r.state;if(!/district court/i.test(r.court_type||r.court))return "";return states.get(norm(r.court.replace(/\s+\([^)]*\)$/,"").split(/district of /i).at(-1)))||"";}
function birthState(p){const x=p.birth_state||p.birth_country||"";return !x?"":x==="VA (now WV)"?"WV":codes.includes(x)?x:states.get(norm(x))||"foreign";}
function zodiac(date){if(!/^\d{4}-\d\d-\d\d$/.test(date||""))return "";const n=+date.slice(5,7)*100+ +date.slice(8);return [["Capricorn",120],["Aquarius",219],["Pisces",321],["Aries",420],["Taurus",521],["Gemini",621],["Cancer",723],["Leo",823],["Virgo",923],["Libra",1023],["Scorpio",1122],["Sagittarius",1222]].find(x=>n<x[1])?.[0]||"Capricorn";}
const years=x=>[...String(x).matchAll(/\b(17\d\d|18\d\d|19\d\d|20\d\d)\b/g)].map(v=>+v[1]);
const career=(r,d)=>(r.professional_career||[]).flatMap(x=>String(x).split(/;\s*/)).filter(x=>!d||!years(x).length||Math.min(...years(x))<=+d.slice(0,4));
const education=(r,d)=>(r.education||[]).filter(x=>!d||!Number(x.year)||Number(x.year)<=+d.slice(0,4));
const faculty=/\b(professor|lecturer|instructor|faculty|teaching fellow|adjunct|visiting scholar|dean of|law school dean)\b/i;
const branches={
"United States Army":/\b(?:U\.?\s*S\.?\s*Army|United States Army|Army Air Corps|Army Air Forces|Union Army|Continental Army|Army National Guard)\b/i,
"United States Navy":/\b(?:U\.?\s*S\.?\s*Navy|United States Navy|U\.?\s*S\.?\s*Naval|Naval Reserve)\b/i,
"United States Marine Corps":/\b(?:U\.?\s*S\.?\s*Marine Corps|United States Marine Corps|USMC|Marine Corps Reserve)\b/i,
"United States Air Force":/\b(?:U\.?\s*S\.?\s*Air Force|United States Air Force|USAF|Air Force Reserve)\b/i,
"United States Coast Guard":/\b(?:U\.?\s*S\.?\s*Coast Guard|United States Coast Guard|Coast Guard Reserve)\b/i,
"United States Space Force":/\b(?:U\.?\s*S\.?\s*Space Force|United States Space Force|USSF)\b/i,
"National Guard":/\bNational Guard\b/i,"Union Army":/\bUnion Army\b/i,"Continental Army":/\bContinental Army\b/i,
"Confederate States Army":/\b(?:Confederate(?: States)? Army|Confederate military|Confederate cavalry)\b/i,"Confederate States Navy":/\bConfederate(?: States)? Navy\b/i,
"State militia":/\b(?:state militia|militia of|[A-Z][a-z]+ militia)\b/,"United States Merchant Marine":/\bMerchant Marine\b/i};
const branch=(k,r,d)=>career(r,d).filter(x=>branches[k].test(x)&&!/\b(?:civilian employee|civilian attorney|civilian counsel|private practice|law clerk|judge,|court of appeals)\b/i.test(x));
const us=Object.keys(branches).filter(x=>!x.startsWith("Confederate")&&x!=="State militia"&&x!=="United States Merchant Marine");
const military=(r,d,keys=Object.keys(branches))=>[...new Set(keys.flatMap(k=>branch(k,r,d)))];
const terms=[],add=(label,aliases,test,group)=>terms.push(term(label,aliases,test,group));
for(const [label,aliases,re] of [
["Lawyers",["lawyer","attorney","legal profession","barrister","prosecutor"],/\b(?:private practice|law clerk|attorney|lawyer|barrister|legal counsel|general counsel|prosecutor|solicitor|judge advocate)\b/i],
["Physicians",["doctor","doctors","physician","medical doctor","surgeon"],/\b(?:physician|surgeon|medical doctor|medical practice)\b/i],
["State legislature",["state senator","state representative","state assembly","state house","state senate","state legislator","government service"],/\b(?:state senator|state representative|state legislator|state legislature|member, [^,]*(?:house of representatives|state senate|general assembly|house of delegates|legislature))\b/i],
["State executive",["governor","lieutenant governor","state attorney general","government service"],/\b(?:governor|lieutenant governor|attorney general, (?:state|commonwealth)|state attorney general|secretary of state, (?:state|commonwealth))\b/i],
["Federal executive",["federal agency","executive branch","cabinet","ambassador","government service"],/\b(?:U\.S\. attorney|United States attorney|assistant U\.S\. attorney|U\.S\. Department of|United States Department of|U\.S\. solicitor general|U\.S\. ambassador|White House counsel|secretary of (?:war|defense|state|treasury)|Federal Trade Commission|Securities and Exchange Commission|Department of Justice)\b/i],
["Federal legislature",["congress","congressman","u.s. senator","government service"],/\b(?:U\.S\. (?:House of Representatives|Senate|Congress|senator|representative)|United States (?:Senate|House of Representatives))\b/i],
["State judiciary",["state judge","state court judge","government service"],/\b(?:judge|justice|chief judge|chief justice), [^,]*(?:state court|superior court|circuit court|supreme court|court of appeals|district court)\b/i],
["Academics / faculty",["professor","teaching","faculty","lecturer"],faculty]
])add(label,aliases,(r,p,d)=>career(r,d).filter(x=>re.test(x)&&!(label==="State legislature"&&/U\.S\. (?:house|senate)|United States (?:house|senate)/i.test(x))&&!(label==="State executive"&&/\b(?:candidate for|campaign for|fundraiser|field staff)\b/i.test(x))&&!(label==="State judiciary"&&/U\.S\.|United States/i.test(x))),"Professions");
add("Military Service — All branches",["veterans","armed forces","military service"],(r,p,d)=>military(r,d),"Military");
add("United States Military",["us armed forces","us military"],(r,p,d)=>military(r,d,us),"Military");
add("Confederate Military",["confederacy","csa","csn"],(r,p,d)=>military(r,d,["Confederate States Army","Confederate States Navy"]),"Military");
for(const key of Object.keys(branches)){add(key,[key.replace("United States ",""),key.replace("Confederate States ","Confederate ")],(r,p,d)=>branch(key,r,d),"Military");if(us.includes(key)&&!["National Guard","Union Army","Continental Army","United States Space Force"].includes(key))add(key+" Reserve",[key.replace("United States ","")+" reserves",key.replace("United States ","")+" reserve","reserve","reserves"],(r,p,d)=>branch(key,r,d).filter(x=>/\breserve[s]?\b/i.test(x)),"Military");}
for(const [label,aliases,from,to,explicit] of [
["American Revolutionary War",["revolutionary war","war of independence"],1775,1783],["War of 1812",["1812"],1812,1815],["Mexican–American War",["mexican war"],1846,1848],["American Civil War",["civil war"],1861,1865],["Spanish–American War",["spanish american war"],1898,1898],["World War I",["wwi","ww1","first world war"],1917,1918],["World War II",["wwii","ww2","second world war"],1941,1945],["Korean War",["korea","korean conflict"],1950,1953],["Vietnam War",["vietnam","vietnam veterans"],1964,1975],["Gulf War",["desert storm","desert shield","persian gulf war"],1990,1991],["Global War on Terror",["gwot","war on terror","global war on terrorism","post 9/11"],2001,2021],["War in Afghanistan",["afghanistan","afghan war","operation enduring freedom","operation freedoms sentinel"],2001,2021,true],["Iraq War",["iraq","operation iraqi freedom","operation new dawn"],2003,2011,true]
])add(label,aliases,(r,p,d)=>{
  const direct=(r.professional_career||[]).filter(x=>Object.values(branches).some(re=>re.test(x))&&!/\bcivilian (?:employee|attorney|counsel)\b/i.test(x));
  const hits=[];
  for(const x of direct){
    const segments=x.split(/;\s*/);
    for(const seg of segments){
      const y=years(seg);
      if(d&&y.length&&Math.min(...y)>+d.slice(0,4))continue;
      // Whole words prevent World War I from matching World War II.
      if([label,...aliases].some(a=>(" "+norm(seg)+" ").includes(" "+norm(a)+" "))&&(!y.length||Math.min(...y)<=to&&Math.max(...y)>=from)){
        hits.push(seg+" (conflict/location explicitly named in military record)");
      }
    }
  }
  if(!explicit)for(const x of military(r,d)){
    const y=years(x);
    const end=/\d{4}\s*-\s*$/.test(x)?(d?+d.slice(0,4):new Date().getFullYear()):Math.max(...y);
    if(y.length&&Math.min(...y)<=to&&end>=from)hits.push(x+" (service during conflict years; deployment not established)");
  }
  return [...new Set(hits)];
},"Wars");
for(const gender of ["Male","Female"])add(gender,gender==="Male"?["men","gender","sex"]:["women","gender","sex"],(r,p)=>ev(p.gender===gender,"FJC gender: "+p.gender),"Demographics");
for(const [label,aliases,re] of [["White",["caucasian"],/(?:^|\/)White(?:\/|$)/i],["Black / African American",["black","african american"],/African American|Afro-Latino/i],["Hispanic / Latino",["hispanic","latino","latina"],/Hispanic|Latino/i],["Asian / Pacific Islander American",["asian american","pacific islander","aapi"],/Asian American|Pacific Islander/i],["American Indian / Alaska Native",["native american","american indian","alaska native"],/American Indian|Alaska Native/i]])add(label,aliases,(r,p)=>ev(re.test(p.race||""),"FJC race/ethnicity: "+p.race),"Demographics");
for(const [label,aliases,test] of [["Born in state of district",["born in state represented","in state","native born","home state"],(r,p)=>!!courtState(r)&&courtState(r)===birthState(p)],["Born outside state of district",["born outside state represented","out of state","born elsewhere"],(r,p)=>!!courtState(r)&&!!birthState(p)&&birthState(p)!==courtState(r)],["Born abroad",["foreign born","outside United States"],(r,p)=>birthState(p)==="foreign"],["Birthplace unknown",["unknown birthplace"],(r,p)=>!birthState(p)]])add(label,aliases,(r,p)=>ev(test(r,p),"FJC birthplace: "+[p.birth_city,p.birth_state||p.birth_country].filter(Boolean).join(", ")),"Birthplace");
for(const name of ["Capricorn","Aquarius","Pisces","Aries","Taurus","Gemini","Cancer","Leo","Virgo","Libra","Scorpio","Sagittarius"])add(name,["zodiac","astrology","star signs"],(r,p)=>ev(zodiac(p.birth_date)===name,"FJC birth date: "+p.birth_date),"Zodiac");
const parents={"Harvard University":["harvard"],"Yale University":["yale"],"Columbia University":["columbia"],"Cornell University":["cornell"],"Princeton University":["princeton"],"University of Pennsylvania":["university of pennsylvania","penn law","upenn"],"Dartmouth College":["dartmouth"],"Brown University":["brown university"],"University of Virginia":["university of virginia","uva"],"University of Chicago":["university of chicago"],"New York University":["new york university","nyu"],"University of Michigan":["university of michigan"],"University of California, Berkeley":["university of california berkeley","berkeley law","boalt hall"],"Duke University":["duke"],"Northwestern University":["northwestern"],"Georgetown University":["georgetown"],"Stanford University":["stanford"],"University of Alabama":["university of alabama","alabama law school"],"University of Mississippi":["university of mississippi","ole miss"],"Louisiana State University":["louisiana state university","lsu"],"University of Texas at Austin":["university of texas at austin","university of texas law school","university of texas school of law"],"College of William and Mary":["college of william and mary","college of william mary","william and mary","william mary"]};
const same=(name,school)=>[name,...(parents[name]||[])].some(a=>norm(school).includes(norm(a)));
const law=/\b(?:j d|l l b|llb|jd|l l m|llm|s j d|j s d|law school|school of law|college of law|law department)\b/;
function edu(r,d,schools,onlyLaw=false,type=""){const matches=s=>schools.some(k=>same(k,s));const out=education(r,d).filter(x=>matches(x.school)&&(!onlyLaw||law.test(norm(x.school+" "+x.degree)))&&(!type||(type==="undergraduate"?/\b(?:b a|a b|b s|b s c|b b a|bachelor|b s e|a s|a a)\b/.test(norm(x.degree)):!law.test(norm(x.school+" "+x.degree))&&/\b(?:m a|a m|m s|m b a|ph d|doctor|master|d phil)\b/.test(norm(x.degree))))).map(x=>[x.school,x.degree,x.year].filter(Boolean).join(" · "));if(!type)out.push(...career(r,d).filter(x=>faculty.test(x)&&matches(x)&&(!onlyLaw||law.test(norm(x)))));return out;}
const groups={
"Ivy League":["Harvard University","Yale University","Columbia University","Cornell University","Princeton University","University of Pennsylvania","Dartmouth College","Brown University"],
"SEC":["University of Alabama","Auburn University","University of Arkansas","University of Florida","University of Georgia","University of Kentucky","Louisiana State University","University of Mississippi","Mississippi State University","University of Missouri","University of Oklahoma","University of South Carolina","University of Tennessee","University of Texas at Austin","Texas A&M University","Vanderbilt University"],
"ACC":["Boston College","Clemson University","Duke University","Florida State University","Georgia Institute of Technology","University of Louisville","University of Miami","University of North Carolina","North Carolina State University","University of Notre Dame","University of Pittsburgh","Southern Methodist University","Stanford University","Syracuse University","University of Virginia","Virginia Tech","Wake Forest University","University of California, Berkeley"],
"Big Ten":["University of Illinois","Indiana University","University of Iowa","University of Maryland","University of Michigan","Michigan State University","University of Minnesota","University of Nebraska","Northwestern University","Ohio State University","University of Oregon","Pennsylvania State University","Purdue University","Rutgers University","University of California, Los Angeles","University of Southern California","University of Washington","University of Wisconsin"],
"Big 12":["University of Arizona","Arizona State University","Baylor University","Brigham Young University","University of Central Florida","University of Cincinnati","University of Colorado","University of Houston","Iowa State University","University of Kansas","Kansas State University","Oklahoma State University","Texas Christian University","Texas Tech University","University of Utah","West Virginia University"],
"T14 Law Schools":["Yale University","Harvard University","Stanford University","Columbia University","University of Chicago","New York University","University of Pennsylvania","University of Virginia","University of Michigan","University of California, Berkeley","Duke University","Northwestern University","Cornell University","Georgetown University"]};
for(const [label,schools] of Object.entries(groups))add(label,label==="T14 Law Schools"?["t14","t-14","top fourteen","top 14"]:label==="SEC"?["southeastern conference"]:label==="ACC"?["atlantic coast conference"]:[],(r,p,d)=>edu(r,d,schools,label.startsWith("T14")),"Education groups");
for(const school of Object.keys(parents)){add(school,parents[school],(r,p,d)=>edu(r,d,[school]),"Institutions");add(school+" — Law School",parents[school].map(x=>x+" law school"),(r,p,d)=>edu(r,d,[school],true),"Institutions");for(const type of ["undergraduate","graduate"])add(school+" — "+type,parents[school].map(x=>x+" "+type),(r,p,d)=>edu(r,d,[school],false,type),"Institutions");}
function catalog(records,profiles,parties){
const extra=[];
for(const name of new Set(records.map(r=>r.name).filter(Boolean)))extra.push(term(name,[],r=>ev(nameNorm(r.name)===nameNorm(name),r.name),"Judges"));
for(const p of new Set(records.map(r=>r.president).filter(x=>x&&!x.startsWith("None"))))extra.push(term(p,["appointing president "+p],r=>ev(r.president===p,p),"Appointing presidents"));
for(const party of new Set(Object.values(parties).filter(x=>x&&x.length>1)))extra.push(term(party+" — appointing president's party",[party,party+" party",...(party==="Democrat"?["democratic party","democratic","dnc"]:party==="Republican"?["gop","republican party"]:[])],r=>ev(parties[r.president]===party,"Appointed by "+r.president+" ("+party+")"),"Political parties"));
for(const race of new Set(Object.values(profiles).map(p=>p.race).filter(Boolean)))extra.push(term(race+" — exact FJC category",[race],(r,p)=>ev(p.race===race,"FJC race/ethnicity: "+race),"Demographics"));
const schools=new Set(records.flatMap(r=>(r.education||[]).map(x=>x.school)).filter(Boolean));
for(const school of schools){
  extra.push(term(school,[],(r,p,d)=>edu(r,d,[school]),"Institutions"));
  const parent=school.replace(/\s+(?:school|college|department|faculty|division) of (?:law|medicine|business|education|engineering|arts and sciences)\b.*$/i,"").replace(/\s+law (?:school|department)\b.*$/i,"").trim();
  if(parent!==school&&/(?:university|college|institute)/i.test(parent)){
    extra.push(term(parent,[],(r,p,d)=>edu(r,d,[parent]),"Institutions"));
    if(/law/i.test(school))extra.push(term(parent+" — Law School",[],(r,p,d)=>edu(r,d,[parent],true),"Institutions"));
    for(const type of ["undergraduate","graduate"])extra.push(term(parent+" — "+type,[],(r,p,d)=>edu(r,d,[parent],false,type),"Institutions"));
  }
}
return [...new Map([...extra,...terms].map(x=>[(x.group==="Judges"?"judge:":"")+x.label,x])).values()];
}
function suggestions(query,all){
  const q=norm(query);if(!q)return [];
  const group={demographics:"Demographics",race:"Demographics",ethnicity:"Demographics",birthplace:"Birthplace",birth:"Birthplace",military:"Military",wars:"Wars",party:"Political parties",parties:"Political parties",president:"Appointing presidents",presidents:"Appointing presidents",professions:"Professions",occupations:"Professions",zodiac:"Zodiac",education:"Education groups",conferences:"Education groups"};
  const score=x=>x.aliases.some(a=>norm(a)===q)?0:x.group==="Judges"&&nameNorm(x.label)===nameNorm(query)?0:x.group==="Judges"?1:2;
  return all.filter(x=>x.group===group[q]||(x.group==="Judges"?nameMatch(query,x.label):x.aliases.some(a=>norm(a).includes(q))))
    .sort((a,b)=>score(a)-score(b)||a.label.localeCompare(b.label)).slice(0,40);
}
function find(query,all){
  const q=norm(query);if(!q)return null;
  const judge=all.find(x=>x.group==="Judges"&&nameNorm(x.label)===nameNorm(query));
  if(judge)return judge;
  const background=all.find(x=>x.group!=="Judges"&&norm(x.label)===q)||all.find(x=>x.group!=="Judges"&&x.aliases.some(a=>norm(a)===q));
  if(background)return background;
  if(all.some(x=>x.group==="Judges"&&nameMatch(query,x.label)))return term(query,[],r=>ev(nameMatch(query,r.name),r.name),"Judges");
  return null;
}
function free(query,r,p,d){const q=norm(query);if(!q)return [];return [...education(r,d).filter(x=>norm(x.school+" "+x.degree).includes(q)).map(x=>[x.school,x.degree,x.year].filter(Boolean).join(" · ")),...career(r,d).filter(x=>norm(x).includes(q)),...ev(norm(r.name).includes(q),r.name),...ev(norm(r.president).includes(q),r.president)];}
function run(query,criteria,records,profiles,date){const m=new Map();for(const r of records){if(date&&!active(r,date))continue;const p=profiles[r.nid]||{},hits=criteria?criteria.test(r,p,date):free(query,r,p,date);if(!hits.length)continue;const key=r.nid||r.name;if(!m.has(key))m.set(key,{judge:r,courts:[],evidence:[],appointments:[]});m.get(key).courts.push(r.court);m.get(key).evidence.push(...hits);m.get(key).appointments.push(r);}return [...m.values()].map(x=>({...x,courts:[...new Set(x.courts)],evidence:[...new Set(x.evidence)]})).sort((a,b)=>a.judge.name.localeCompare(b.judge.name));}
window.fjcJudgeSearch={catalog,suggestions,find,run,active,zodiac,birthState};
})();