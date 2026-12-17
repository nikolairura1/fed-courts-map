# Historical judicial district geography

The FJC historical service export gives judicial personnel and dates, not
polygons. NEVER label current-day district polygons as historical boundaries.

## Verified candidate GIS datasets

* ICPSR 100069, United States District Court Boundary Shapefiles (1900–2000):
  https://www.icpsr.umich.edu/sites/icpsr/view/studies/100069/versions/V1
  Described as annual district shapefiles with a county-to-district crosswalk.
  **License listed by ICPSR: CC BY 4.0.** Direct archive download and field schema remain unverified. ICPSR metadata lists a decadal time range even though the study summary describes annual shapefiles; inspect the package before asserting year-by-year geometry.
* Newberry Library Atlas of Historical County Boundaries:
  https://publications.newberry.org/ahcb/pages/United_States.html
  Provides historical county geometry, NOT federal judicial district assignments.
* FJC state judicial district organization records:
  https://www.fjc.gov/history/courts
  Statutory district changes and county assignments need structured transcription.

## Implemented historical geography (December 17, 2026)

The History tab uses its own date-aware Leaflet layer, clearing and replacing
shapes when the selected date changes, modeled on the Congress Map architecture.
The live Districts, Circuits, and SCOTUS layers are separate and preserved.

* California: legal 37th-parallel Northern/Southern division beginning in 1850;
  statewide District of California (1866–1886); reconstituted district boundaries
  using FJC enumerated county assignments (1886, 1900, 1911 and 1966).
  The latter are rendered from modern census county outlines keyed to FIPS.
  All 58 California counties are assigned once per recorded period; old county
  formation changes and specialized federal-park exceptions are not yet modeled.
* Other legally statewide court periods: New York, Louisiana, Texas, Florida,
  Missouri, Washington. Modern exterior state outlines are used as reference.
* All other earlier areas appear as gray *modern state reference outlines*, not
  invented historical federal districts. Post-2000 modern judicial district
  polygons are shown as reference unless source-verified historical shapes exist.

**ICPSR blocker:** A GitHub Actions network probe on 2026-12-17 received
HTTP 403 from both ICPSR and openICPSR archive endpoints. The 1900–2000
shapefile package has NOT been imported. The script
`scripts/import_historical_geography.py` supports audited extraction,
source-ID to FJC court crosswalk, geometry validation and annually date-stamped
GeoJSON snapshots. Only a human-verified manifest is accepted by the site.

The repo runs `scripts/test-live-map.cjs` and
`scripts/test-historical-map.cjs` in CI, checking live district/circuit clicks
and legal California boundary transitions against real FJC history.

## Expanded source-backed map coverage (December 17, 2026)

The project now holds **67 date-ranged legal-history records across 40 states**:
- 30 county-assignment reconstructions covering CA, LA, AL, WA, WI,
  MS, IL, AR, TN, OH, WV, IN and MI. These include California's historical four-district
  creation, Louisiana's Middle District effective in April 1972,
  Illinois's 1978 reorganization, Mississippi's 1912 and 1950 transfers,
  and Arkansas's successive district transfers through 1940.
- One California 37th-parallel split.
- 36 historically statewide periods, including 23 states that have only
  one statewide Article III district court throughout the available FJC
  judicial-service roster. The latter are **directory-supported inferences**,
  not independent statute-by-statute proof of unchanged boundaries.

All county-group assignments exactly partition the modern county identifiers
in the corresponding state, with no duplicates, as checked by CI. The FJC
source lists sometimes predate the formation of certain present-day counties;
those descendants are represented by their present-day polygons. The map is
not yet a period-accurate historical county atlas.

**Rendering conventions:**
- Dark teal: mapped FJC statutory districts.
- Light teal (dashed): states with a single statewide court supported by
  FJC historical court records; precise exterior geography remains modern.
- Gray: modern reference shapes where historic court polygons are not yet
  reconstructed. These are **never** portrayed as verified historic lines.
- States that had not been admitted generally do not appear before statehood;
  historic Maine's separate federal district is an explicit exception.

The map includes previous/next *documented boundary-change* navigation, as
well as a year slider and an exact date field. Clicking a district now filters
the full historical roster in place, with an explicit clear control; shareable
URLs retain the selected date. The eventual unified-canvas plan is documented
in `HISTORY_INTEGRATION.md`.


## Second expansion: Iowa, Kentucky, Georgia, Pennsylvania, Florida, Oklahoma

Added 31 legal boundary periods (98 across 45 states in total):
- Iowa: statewide district from statehood, then the Northern/Southern split and successive transfers from 1882 onward.
- Kentucky: original district before statehood, temporary abolition in 1801–02, and 1901 Eastern/Western split.
- Georgia: founding statewide district, three-district county partitions from 1926 onward.
- Pennsylvania: founding statewide district, three-district maps from 1901, Blair County's 1942 and 1947 transfers, and Schuylkill's 1999 transfer.
- Florida: complete modern-county crosswalk from 1937, Middle District creation in 1962, Madison transfer in 1979, and Collier/Glades/Hendry transfer in 1989.
- Oklahoma: county crosswalk from 1911, Northern District establishment in 1925, and later county transfers.

All new assignments are checked against the existing FJC service court names and county topology. Historical county name variants were normalized; McCreary (KY) and Cotton (OK) are represented in the districts of their parent counties before formation. Earlier multi-district periods in Georgia, Pennsylvania, Florida and Oklahoma remain explicitly unverified where modern-county crosswalks are incomplete or historic boundaries split counties. All reconstructed polygons still use modern county geography.

The FJC dates of enactment are not necessarily legal effective dates. Florida's 1962, 1978 and 1988 changes and Pennsylvania's 1998 change use the effective dates in the statutory notes to [28 U.S.C. § 89](https://uscode.house.gov/us/usc/119-124/t28/s89/) and [28 U.S.C. § 118](https://uscode.house.gov/us/usc/119-134/t28/s118/). Other new periods use the dates reported by FJC unless independently established otherwise.

## Recommended historical geography data contract

Store each verified geometry change point (not 238 annual duplicates) with:
- effective_start: ISO date, inclusive
- effective_end: ISO date, exclusive or null
- court_id: FJC court identifier or a carefully audited crosswalk
- court_name, source_url, legal_authority, vintage
- geometry: WGS84 GeoJSON Polygon/MultiPolygon

For 1900–2000, retain the published annual snapshots until it is verified
which boundaries changed within each year. Year-level GIS data cannot support
day-level boundary precision without independent legal-history confirmation.

**Quality checks before publishing:**
1. Verify CRS and convert to EPSG:4326, and validate geometry.
2. Match dataset district identifiers to FJC court names, with unmatched report.
3. Check sample years (1900, 1929, 1950, 1980, 2000) against FJC maps.
4. Show historical geometry only when an authenticated snapshot exists;
   otherwise show a clear 'geography not available' notice.
5. Keep the present-day district layer untouched until historical data passes checks.

## Portrait strategy

Do not infer portrait identity from name alone. Every published image must
have evidence linking that image to the correct FJC judge identity (nid),
and record image_url, source_url, attribution, and license/status.

Priority sources:
1. FJC Federal Judge Portrait Gallery: https://www.fjc.gov/portrait-gallery
2. Wikimedia Commons image files with credible subject descriptions:
   https://commons.wikimedia.org/wiki/Category:Federal_judges_of_the_United_States
3. Library of Congress Prints and Photographs:
   https://www.loc.gov/pictures/
4. Supreme Court Curator's historic collection:
   https://www.supremecourt.gov/about/historicCollections.aspx

FJC's searchable portrait gallery lists only 115 items at the time this
project plan was written. Supreme Court archival images may have reproduction
restrictions; check individual rights notices. Do not assume that every
archival government-held image is public domain.

Future candidate queue should preserve:
  nid, name, court, service_dates, candidate_image_url, candidate_source_url,
  verification_status, license, reviewer, checked_at.

Avoid generative or simulated portraits. Show 'No verified portrait' when none
can be authenticated.

## Third expansion: nationwide coverage and partial county mapping

The legal boundary record now covers all 50 states in 243 periods, including 95 explicitly partial periods. This expands New England, the South, Texas, New York, Pennsylvania, and numerous earlier nineteenth-century gaps. Each source is recorded with its period; county identifiers are explicitly keyed by modern FIPS codes in newly reconstructed periods. Virginia independent cities follow their documented parent counties where possible. NC's early shared district appointments use the FJC combined court identity. The code never treats unassigned counties as part of a guessed district.

- Dark teal: recorded statutory assignment over modern outlines.
- Amber: a statutory reconstruction with unresolved county crosswalks. The assigned portions are drawn while unresolved counties stay gray.
- Gray: no boundary assertion. A partial reconstruction is not a period-accurate map.

Known remaining limitations: historical state/territory outlines, former counties and county splits, the District of Potomac crossing present state lines, judicial jurisdiction outside modern states (including Indian Territory), exact geographies of reservations and national parks, and full circuit realignments. The FJC tables sometimes use enactment rather than effective dates; confirmed delayed dates were used for the 1978 New York and 1980 North Carolina/Texas changes, and the 1911 South Carolina judicial code (effective 1912). Some other dates still require statutory audit. Present-day and historical court lines are not assumed identical. The ICPSR/Newberry geometry import remains a separate next step.

### Historical state and territory atlas

The Newberry Library Atlas of Historical County Boundaries state/territory TopoJSON is imported from Lincoln Mullen's [historical-us-boundaries repository](https://github.com/lmullen/historical-us-boundaries/blob/master/us.json) (data derived from Newberry; source file retained as `historical-state-atlas.json`). Atlas date ranges are inclusive and cover 1783–2000. Territory shapes are context only, not court jurisdiction polygons. Single statewide courts use the date-specific exterior state outline where available, except Massachusetts before Maine statehood and Virginia before West Virginia statehood because those historical parent-state outlines would improperly subsume separate court areas. County-group reconstructions still use modern counties; the Newberry county atlas is not yet imported.
