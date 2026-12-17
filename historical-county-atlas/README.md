# Historical county atlas

Source: [Newberry Atlas of Historical County Boundaries](https://publications.newberry.org/ahcb/) via [USAboundariesData](https://github.com/ropensci/USAboundariesData/blob/master/data/counties_historical_lores.rda). Original XZ R data SHA256: 2c3b47d958c7225b562612e7603b5c031d961a480ba70f0d55d08693f8cae42a. Low-resolution (0.05 degree simplified) boundary versions are inclusive on both dates. The generated TopoJSON covers 51 states/DC, 1789–2000, including former counties, unorganized areas and historical independent cities. One source row is duplicated in the Virginia and DC historical-area logic only when relevant to their former jurisdictions; the frontend loads only affected states.

FJC legal organization tables, linked in historical-boundary-periods.json, assign counties to districts. historical-county-source-assignments.json preserves additional statutory county names for source table rows, including extinct counties. Positive assignments match FJC source county names or modern county crosswalk identifiers; negative assignments are reconstructions: near-complete spatial inheritance (98% overlap, no competing district over 1%), the early Louisiana county-to-parish crosswalk, same-period historical county continuity, earlier/later geographic overlap, adjacent shared-boundary length, or nearest assigned area as a last resort. These are amber, not independently verified. The completion pass assigns every atlas county-area version overlapping a modeled legal county-group period. Last-resort guesses are still amber. Some lake and unorganized polygons are included in unresolved counts. Statutory splits through a county are rendered where a line-specific reconstruction is available; otherwise the county is assigned approximately. The first Florida district split uses an estimated 26.95° N line through Charlotte Harbor. Territorial jurisdiction and circuit history are separate research problems.

Regenerate using Python, numpy and shapely (2+):

```sh
python scripts/build-historical-county-atlas.py counties_historical_lores.rda historical-boundary-periods.json historical-county-source-assignments.json historical-county-atlas
```

Louisiana early county/parish parent mapping: https://publications.newberry.org/ahcb/documents/LA_Individual_County_Chronologies.htm and https://lasc.libguides.com/c.php?g=1158543&p=8457334. For dates after 2000, the renderer falls back to modern county boundaries. No inferred assignments are promoted to verified legal status.
