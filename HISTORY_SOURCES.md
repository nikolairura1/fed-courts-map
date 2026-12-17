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
