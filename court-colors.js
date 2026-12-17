/* One palette for present-day and historical federal court maps. */
(() => {
  const colors={1:"#8B4513",2:"#556B2F",3:"#708090",4:"#4682B4",5:"#D2691E",6:"#8B008B",7:"#2F4F4F",8:"#CD5C5C",9:"#9ACD32",10:"#F0E68C",11:"#20B2AA",12:"#FF6347"};
  const ordinals=["First","Second","Third","Fourth","Fifth","Sixth","Seventh","Eighth","Ninth","Tenth","Eleventh"];
  const historicCircuits={"Eastern Circuit":"#597ec2","Middle Circuit":"#cf8152","Southern Circuit":"#7f9952","California Circuit":"#d4b96b"};
  const circuit=value=>colors[Number(value)]||colors[ordinals.indexOf(String(value).replace(/ Circuit$/,""))+1]||(value==="District of Columbia Circuit"?colors[12]:historicCircuits[value])||"#cccccc";
  const territory={91:"#ff4500",92:"#daa520",93:"#800080",94:"#00ff00"};
  const direction=name=>String(name||"").toLowerCase().match(/\b(northern|southern|eastern|western|middle|central)\b/)?.[1]||"";
  function district(p,modern=[]){
    let code=p.jdcode??p.code;
    const court=p.court||p.name||"";
    if(code==null){
      const key=direction(court);
      const named=String(court).toLowerCase().replace(/^(?:u\.s\. district court for the )?/,"");
      const matches=modern.filter(g=>g.properties?.state===p.state&&direction(g.properties.name)===key);
      // Match modern jurisdiction identities, not merely the state of extinct local districts.
      const statewide=/^district of /i.test(named)||p.state==="DC";
      if(matches.length===1&&(key||statewide))code=matches[0].properties.jdcode;
      if(code==null&&p.state==="DC")code=0;
      if(code==null&&statewide)code={GU:91,MP:92,PR:93,VI:94}[p.state];
    }
    if(code!=null&&Number.isFinite(Number(code)))return territory[code]||colors[Number(code)%11||11];
    // Extinct courts: consistent colors by legal name, independent of date and boundary quality.
    let hash=0;for(const c of court.toLowerCase())hash=(Math.imul(hash,31)+c.charCodeAt(0))>>>0;
    return colors[hash%11+1];
  }
  window.fjcCourtColors={district,circuit};
})();
