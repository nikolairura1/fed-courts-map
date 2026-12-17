#!/usr/bin/env python3
"""Convert an inspected ICPSR court-district shapefile collection to year GeoJSON.

Usage:
  pip install geopandas pyogrio shapely
  python scripts/import_historical_geography.py /path/to/extracted/icpsr \
      --district-field DISTRICT --year 1900 --dry-run

First inspect fields using --dry-run, then choose an actual district identifier.
Do not publish until the FJC district-ID crosswalk and rights have been audited.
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
    p.add_argument("--out",type=Path,default=Path("historical-geography"))
    args=p.parse_args()

    try:import geopandas as gpd
    except ImportError as exc:raise SystemExit("pip install geopandas pyogrio shapely") from exc
    shapes=sorted(args.folder.rglob("*.shp"))
    if not shapes:raise SystemExit("No shapefiles found. Unzip the ICPSR layer package first.")
    entries=[]
    args.out.mkdir(parents=True,exist_ok=True)
    for path in shapes:
        years=re.findall(r"(?<!\d)(19\d\d|2000)(?!\d)",str(path))
        if not years:continue
        year=int(years[-1])
        if args.year and year != args.year:continue
        gdf=gpd.read_file(path)
        if args.district_field not in gdf.columns:
            print(json.dumps({"file":str(path),"year":year,"columns":list(gdf.columns)}))
            if args.dry_run:continue
            raise SystemExit(f"Missing district field {args.district_field!r} in {path}")
        if gdf.crs is None:raise SystemExit(f"Missing CRS for {path}; inspect .prj before converting")
        if gdf.geometry.isna().any() or (~gdf.geometry.is_valid).any():
            raise SystemExit(f"Invalid geometry in {path}: investigate before publishing")
        gdf=gdf[[args.district_field,"geometry"]].to_crs("EPSG:4326")
        ids=gdf[args.district_field].astype(str)
        if ids.isna().any() or (ids.str.strip()=="").any():
            raise SystemExit(f"Missing district IDs in {path}")
        gdf["district_id"]=ids
        if args.dry_run:
            print(json.dumps({"file":str(path),"year":year,"features":len(gdf),
                              "district_count":gdf.district_id.nunique(),
                              "sample_ids":list(gdf.district_id.unique()[:15])}))
            continue
        gdf=gdf[["district_id","geometry"]].dissolve(by="district_id",as_index=False)
        path_out=args.out/f"{year}.geojson"
        gdf.to_file(path_out,driver="GeoJSON")
        entries.append({"year":year,"file":path_out.name,"district_count":len(gdf),
                        "source_file":str(path.relative_to(args.folder))})
    if args.dry_run:return
    if not entries:raise SystemExit("No historical shapefiles with parseable years found")
    manifest={"status":"requires_manual_validation","dataset":"ICPSR 100069",
              "note":"These geometries must not be served until district-ID mapping and year precision are checked.",
              "years":entries}
    (args.out/"manifest.json").write_text(json.dumps(manifest,indent=2)+"\n")
    print(json.dumps({"years_converted":len(entries),"status":manifest["status"]}))

if __name__=="__main__":main()
