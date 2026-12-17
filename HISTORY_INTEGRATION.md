# Historical map integration plan

## Product direction

The current **History** view is a development-safe staging area, not the
intended final navigation. Ultimately the Federal Judges Map should behave like
the companion Congressional Map: one geographic canvas, one persistent date
selector, and Districts/Circuits/SCOTUS as view modes (rather than separate
historical/current maps).

## Shared data contract

- `historyDate`: one ISO date, with explicit inclusive service dates and
  exclusive termination dates.
- `courtMode`: `district`, `circuit`, or `scotus`.
- `selectedCourt`: stable FJC court identity, not screen coordinates or
  present-day district number.
- `historical-judges.json`: canonical judge service dates and FJC Seat IDs.
- `historical-boundary-periods.json`: chronological legal boundary periods
  with FJC provenance and geometry-confidence category.
- `historical-geography/manifest.json`: optional independently verified
  annual GIS snapshots, with source crosswalk and year precision.
- `us.json`: present-day reference topology, never misrepresented as a
  historically verified county or state shape.

Historical map clicks now dispatch `fjc-select-historical-court` to the
roster and selections clear on `fjc-history-date-redraw`. These events are a
bridge that will survive the switch from the staging map to the primary
Leaflet map.

## Migration milestones

1. Maintain live district/circuit clicks, map initial fit, portraits,
   educational search, and nominee-feed integrity with CI smoke tests.
2. Make the historic roster and boundary layer consume a shared selected date
   while retaining the History tab as a fallback.
3. Provide date-aware district/circuit layers in the existing Leaflet map,
   matching confirmed court identities by date (not fixed modern codes).
4. Move the exact date picker, year slider, and previous/next legal boundary
   controls to a fixed position above the original map.
5. Remove the independent History map only after regression checks and a
   human visual review of key dates (1789, 1855, 1866, 1900, 1950, 1972, 2026).
6. Retain clear display of boundary confidence and source provenance in
   every mode. Unverified geography never appears as verified historical data.

## Links and testing

History URLs use `?view=history&date=YYYY-MM-DD`; these should continue to
resolve after the final integration and open the shared canvas.

CI runs `scripts/test-boundary-data.cjs`, `scripts/test-live-map.cjs`,
and `scripts/test-historical-map.cjs` against the actual FJC roster and
map data. The geography code remains separate to avoid reintroducing the
scope error that previously disabled current district popups.
