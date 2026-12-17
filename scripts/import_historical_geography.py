#!/usr/bin/env python3
"""Import annual historical judicial district shapefiles, with strict ID verification.

Download ICPSR study 100069 using permitted access, unpack its ArcGIS layer
package (often a ZIP archive), and inspect it before running this importer.

  python scripts/import_historical_geography.py /path/to/icpsr \
      --district-field DISTRICT --year 1900 --dry-run

Create crosswalk JSON *after* inspecting source district identifiers:
{
  "source_url": "https://doi.org/10.3886/E100069V1",
  "verified_by": "human reviewer / verification note",
  "district_ids": {
    "SRC_ID": {"map_ref":"district:34","court":"Eastern District of Louisiana"}
  }
}

To convert for review:
  python scripts/import_historical_geography.py /path/to/icpsr \
      --district-field DISTRICT --crosswalk gis-crosswalk.json

Only publish after manual review of court identities, dates, and geometries:
  python scripts/import_historical_geography.py /path/to/icpsr \
      --district-field DISTRICT --crosswalk gis-crosswalk.json --publish

A "verified" manifest is consumed by historical-geography.js. Unverified
layers remain deliberately invisible. This prevents modern district polygons
or mismatched FJC court IDs being represented as historical fact.
"""
import argparse
import json
import re
from pathlib import Path

def main():
    p=argparse.ArgumentParser()
    p.add_argument("folder",type=Path)
    p.add_argument("--district-field",required=True)
    p.add_argument("--year",type=int)
    p.add_argument("--dry-run",action="store_true")
    p.add_argument("--crosswalk",type=Path)
    p.add_argument("--publish",action="store_true")
    p.add_argument("--out",type=Path,default=Path("historical-geography"))
    args=p.parse_args()
    if args.publish and (args.dry_run or not args.crosswalk):
        p.error("--publish requires --crosswalk and must not be combined with --dry-run")
    if not args.dry_run and not args.crosswalk:
        p.error("Supply a verified ID crosswalk for any output, or use --dry-run")

    try:import geopandas as gpd
    except ImportError as exc:raise SystemExit("pip install geopandas pyogrio shapely") from exc
    crosswalk={}
    metadata={}
    if args.crosswalk:
        metadata=json.loads(args.crosswalk.read_text(encoding="utf-8"))
        crosswalk=metadata.get("district_ids",{})
        if args.publish and (not metadata.get("verified_by") or not metadata.get("source_url")):
            raise SystemExit("Publishing requires crosswalk source_url and verified_by")
    shapes=sorted(args.folder.rglob("*.shp"))
    if not shapes:
        raise SystemExit("No .shp found. Unpack the ICPSR layer package first.")
    entries=[]
    args.out.mkdir(parents=True,exist_ok=True)
    for path in shapes:
        years=re.findall(r"(?<!\d)(19\d\d|2000)(?!\d)",str(path))
        if not years:continue
        year=int(years[-1])
        if args.year and year!=args.year:continue
        gdf=gpd.read_file(path)
        if args.district_field not in gdf.columns:
            print(json.dumps({"file":str(path),"year":year,"columns":list(gdf.columns)}))
            if args.dry_run:continue
            raise SystemExit("Missing district column in "+str(path))
        if gdf.crs is None:
            raise SystemExit("Missing CRS in "+str(path)+"; inspect .prj first")
        if gdf.geometry.isna().any() or (~gdf.geometry.is_valid).any():
            raise SystemExit("Empty or invalid geometry in "+str(path))
        if gdf[args.district_field].isna().any():
            raise SystemExit("Null district identifier in "+str(path))
        ids=gdf[args.district_field].astype(str).str.strip()
        if (ids=="").any():raise SystemExit("Blank district ID")
        gdf=gdf[[args.district_field,"geometry"]].to_crs("EPSG:4326")
        gdf["district_id"]=ids.values
        distinct=list(gdf.district_id.unique())
        if args.dry_run:
            print(json.dumps({"file":str(path),"year":year,"rows":len(gdf),
                              "district_count":len(distinct),"sample_ids":distinct[:25]}))
            continue
        missing=[x for x in distinct if x not in crosswalk]
        if missing:raise SystemExit("Unmapped district IDs in "+str(path)+": "+repr(missing))
        for source_id in distinct:
            info=crosswalk[source_id]
            if not isinstance(info,dict) or not info.get("map_ref") or not info.get("court"):
                raise SystemExit("Crosswalk entry needs map_ref and court: "+source_id)
        collapsed=gdf[["district_id","geometry"]].dissolve(by="district_id",as_index=False)
        collapsed["map_ref"]=collapsed.district_id.map(lambda d:crosswalk[d]["map_ref"])
        collapsed["court"]=collapsed.district_id.map(lambda d:crosswalk[d]["court"])
        collapsed["source"]="ICPSR 100069"
        if collapsed.geometry.isna().any() or (~collapsed.geometry.is_valid).any():
            raise SystemExit("Invalid dissolved court geometry "+str(path))
        dest=args.out/f"{year}.geojson"
        collapsed.to_file(dest,driver="GeoJSON")
        entries.append({"year":year,"file":dest.name,"district_count":len(collapsed),
                        "source_file":str(path.relative_to(args.folder))})
    if args.dry_run:return
    if not entries:raise SystemExit("No year-labelled shapefiles found")
    if len({e["year"] for e in entries})!=len(entries):
        raise SystemExit("Duplicate geographic snapshots for the same year")
    manifest={
        "status":"verified" if args.publish else "requires_manual_validation",
        "dataset":"ICPSR 100069",
        "source_url":metadata.get("source_url","https://doi.org/10.3886/E100069V1"),
        "verified_by":metadata.get("verified_by",""),
        "temporal_precision":"annual snapshot, not day-accurate",
        "notes":"Historical GIS should be interpreted at annual resolution. Source county polygons may not be period-perfect.",
        "years":sorted(entries,key=lambda x:x["year"])
    }
    (args.out/"manifest.json").write_text(json.dumps(manifest,indent=2)+"\n",encoding="utf-8")
    print(json.dumps({"years_converted":len(entries),"status":manifest["status"]}))

if __name__=="__main__":main()
