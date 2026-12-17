#!/usr/bin/env python3
"""Populate all-time FJC demographics and Commons portraits by exact FJC ID."""
import datetime as dt, json, re, urllib.request, urllib.parse, hashlib
from pathlib import Path
from collections import defaultdict
from update_fjc import load_csv, iso_date
ROOT=Path(__file__).resolve().parent.parent
OUT=ROOT/"judge-backgrounds.json"
def pick(row,*keys):
    normalized={re.sub(r"[^a-z0-9]","",k.lower()):str(v or "").strip() for k,v in row.items() if k}
    return next((normalized[re.sub(r"[^a-z0-9]","",k.lower())] for k in keys if normalized.get(re.sub(r"[^a-z0-9]","",k.lower()))),"")
def birthday(row):
    raw=pick(row,"Birth Date","Date of Birth","Birthdate")
    date=iso_date(raw)
    if date:return date
    y=pick(row,"Birth Year","Year of Birth")
    m=pick(row,"Birth Month","Month of Birth")
    d=pick(row,"Birth Day","Day of Birth")
    if m and not m.isdigit():
        for fmt in ("%B","%b"):
            try:m=str(dt.datetime.strptime(m,fmt).month);break
            except ValueError:pass
    try:return dt.date(int(y),int(m),int(d)).isoformat()
    except (ValueError,TypeError):return ""
def commons_rows():
    query="""SELECT DISTINCT ?person ?nid ?jid ?image ?article WHERE {
      { ?person wdt:P12000 ?nid . } UNION { ?person wdt:P2736 ?jid . }
      ?person wdt:P18 ?image .
      OPTIONAL { ?article schema:about ?person; schema:isPartOf <https://en.wikipedia.org/> . }
    }"""
    url="https://query.wikidata.org/sparql?"+urllib.parse.urlencode({"query":query,"format":"json"})
    req=urllib.request.Request(url,headers={"User-Agent":"FederalCourtsMap/2.0 (https://github.com/nikolairura1/fed-courts-map)","Accept":"application/sparql-results+json"})
    with urllib.request.urlopen(req,timeout=90) as r:return json.load(r)["results"]["bindings"]
def main():
    rows=load_csv("demographics")
    print("FJC demographic headers:", list(rows[0]))
    people={}; by_jid={}; old=json.loads(OUT.read_text())["people"] if OUT.exists() else {}
    for row in rows:
        nid=pick(row,"nid")
        if not nid:continue
        jid=pick(row,"jid")
        if jid:by_jid[jid.lower()]=nid
        people[nid]={"gender":pick(row,"Gender","Sex"),"race":pick(row,"Race or Ethnicity","Race/Ethnicity"),
                      "birth_date":birthday(row),"birth_city":pick(row,"Birth City","City of Birth"),
                      "birth_state":pick(row,"Birth State","State of Birth"),
                      "birth_country":pick(row,"Birth Country","Country of Birth")}
        for k,v in old.get(nid,{}).items():
            if k.startswith("portrait_") or k in ("image_url","wikipedia_url_verified"):people[nid][k]=v
    assert len(people)>4000, f"Unexpected demographics count: {len(people)}"
    assert sum(bool(p["gender"]) for p in people.values())>3800, "Missing gender column"
    assert sum(bool(p["race"]) for p in people.values())>3800, "Missing race column"
    print("Demographic coverage", {k:sum(bool(p[k]) for p in people.values()) for k in ("gender","race","birth_date","birth_city","birth_state","birth_country")})
    try:
        candidates=defaultdict(list)
        for b in commons_rows():
            v=lambda k:b.get(k,{}).get("value","")
            nid=v("nid") or by_jid.get(v("jid").lower(),"")
            if nid not in people:continue
            image=v("image")
            if not image.startswith("http://commons.wikimedia.org/wiki/Special:FilePath/") and not image.startswith("https://commons.wikimedia.org/wiki/Special:FilePath/"):continue
            filename=urllib.parse.unquote(image.split("/Special:FilePath/",1)[1]).replace(" ","_")
            # Commons URL directly references a file whose Wikidata item has the FJC identifier.
            h=hashlib.md5(filename.encode()).hexdigest()
            quoted=urllib.parse.quote(filename,safe="()_.,-")
            thumb=f"https://upload.wikimedia.org/wikipedia/commons/thumb/{h[0]}/{h[:2]}/{quoted}/250px-{quoted}"
            if not re.search(r"\.(?:jpg|jpeg|png|webp)$",filename,re.I):continue
            candidates[nid].append((v("person"),filename,thumb,v("article")))
        for nid,choices in candidates.items():
            if len({x[0] for x in choices})!=1:continue
            item,filename,thumb,article=sorted(choices)[0]
            p=people[nid];p.update(image_url=thumb,portrait_source="Wikidata P18, exact FJC identifier",portrait_source_url="https://commons.wikimedia.org/wiki/File:"+urllib.parse.quote(filename),portrait_item=item)
            if article.startswith("https://en.wikipedia.org/wiki/"):p["wikipedia_url_verified"]=article
    except Exception as exc:print("Portrait import unavailable; demographics retained:",exc)
    print("Portrait coverage:",sum(bool(p.get("image_url")) for p in people.values()))
    OUT.write_text(json.dumps({"source":"FJC demographics export; Wikidata P12000/P2736 and P18 Commons portraits","people":people},ensure_ascii=False,separators=(",",":"))+"\n")
if __name__=="__main__":main()
