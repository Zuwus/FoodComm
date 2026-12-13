# FoodComm architecture

## Current structure

- `src/main.tsx` boots the React application; `src/app/App.tsx` composes the current screens and interactions.
- `src/features/restaurants/types/` contains restaurant, menu, price, hours, photo, and review contracts.
- `src/features/restaurants/data/fixtures.ts` holds explicitly fictional development records and menus.
- `src/features/restaurants/types/database.ts` contains SQL row shapes, separate from the UI-facing models.
- `src/features/restaurants/services/` contains the repository contract, fixture implementation, and row/presentation mappers.
- `api/restaurants.ts` is the server-side, paginated PostgreSQL read endpoint; its pool and repository are isolated from browser modules.
- `src/styles/App.css` contains application styles; `src/index.css` contains entry-level resets.
- `src/lib/database/serverConfig.ts` validates server-provided database configuration. It is not imported by the browser application.
- `database/migrations/` contains ordered PostgreSQL schema migrations.

## Models and repository

Prices are discriminated as `verified`, `estimate`, or `unknown`. A verified price must have a source and verification timestamp; fixture prices are estimates and are not represented as real restaurant information.

`Restaurant` is the UI-facing presentation model. SQL rows use snake_case, nullable SQL fields, decimal strings, and UUID strings; the row mapper validates and normalizes them before producing the presentation model. The PostgreSQL repository runs only behind the server API. Fixture IDs stay readable and are handled only by `DevelopmentRestaurantRepository`; the browser calls the API through `ApiRestaurantRepository`, never connects directly to PostgreSQL, and falls back to fixtures when there are no database records or the API is unavailable.

Restaurant icons are presentation-only. The presentation mapper uses category slug first, then normalized category/cuisine text; unmatched values use the generic utensil illustration. No icon column is required in PostgreSQL.

The UI requests restaurant lists, search results, details, and menus through `RestaurantRepository`. Database-backed listings, live OpenStreetMap results, and fallback fixtures retain their source identity and support cuisine/category filters, budget and distance filters, and rating/price/distance/review-count sorting.

When a database record and an OSM result have the same normalized name, are within 20 metres, and have no conflicting known addresses, the database record is kept and its linked OSM references are retained. Ambiguous matches and records from separate branches remain distinct. The public listing endpoint returns active or temporarily closed, non-rejected restaurant records; it excludes inactive and rejected records.

Published reviews are the source of truth for restaurant rating and review count. Migration `0002_derived_restaurant_fields.sql` removes the independently stored aggregates and adds `restaurant_review_aggregates`, which uses only published reviews. It returns a null rating and zero count when there are no published reviews. Review write requests must not accept aggregate values.

Operating status is derived rather than stored for database-backed restaurants. Inactive or temporarily closed restaurants are closed. For an active restaurant, evaluate the weekly schedule using the restaurant’s IANA timezone; explicit closed days are closed, while missing schedules or unknown/invalid timezones yield unknown. An overnight schedule belongs to its opening weekday and closes on the next local day when `closes_at <= opens_at`; equal times mean 24 hours. Evaluate the current instant as local weekday and wall-clock time, checking the previous day’s overnight interval first. Repeated DST wall times produce the same schedule result; skipped local times do not occur. No fixed 24-hour UTC arithmetic should be used. The existing fixture open/closed labels remain fictional demo values, not verified schedules.

## Restaurant information sources

OpenStreetMap discovery is the only external restaurant-data integration. Its source references and attribution remain attached to OSM records; OSM tags do not establish prices, ratings, or reviews. Database-backed restaurant fields can carry `restaurant_data_provenance` records with owner, official-website, public-directory, government, or community-report attribution. The public listing maps source name, field, URL/reference, and observation/verification dates, but omits internal provenance notes.

Official menus and owner-submitted menus can be stored in `menus` and `menu_items`; each item has a verified/estimated/unknown price and a menu/owner/community source. The current browser menu repository still reads demo fixtures, so database menus must not be presented as loaded until a server-side retrieval path is added. FoodComm reviews remain the source of rating/count, and only published reviews contribute to the existing aggregate; individual review comments are not currently listed in restaurant profiles. Owner-submitted descriptions, contacts, and schedules should be stored with field-level provenance and verification dates. No paid enrichment provider is configured or required for this workflow; adding one would require a separate cost, licensing, attribution, and data-retention review.

## Migration workflow

The manual Node CLI in `scripts/db/migrate.mjs` uses `pg`; its code is outside `src/` and is not imported by the browser. `npm run db:migrate` is the only command that runs migrations. It is not part of development startup, builds, or API startup. Set `DATABASE_URL` in the server process environment or secret manager before explicitly running it. Never use a `VITE_` variable, commit credentials, or print the connection URL. `.env.example` contains an empty server-only placeholder.

The runner takes a PostgreSQL advisory lock, orders `NNNN_lowercase_name.sql` files, and requires a contiguous sequence starting at `0001`. It records the exact-file SHA-256 checksum in `schema_migrations`, skips matching applied migrations, and stops if an applied file is missing or its checksum changed. Each migration, its successful ledger row, and its successful attempt update commit atomically. Failed migrations are rolled back before their attempt is marked failed. A remaining `running` attempt blocks future runs and must be investigated; the runner never clears or retries it automatically. Use `npm run test:migrations` for offline runner tests.

Do not edit applied migrations. The current `0001_initial_schema.sql` and `0002_derived_restaurant_fields.sql` omit outer transaction wrappers because the runner owns transaction boundaries; it does not strip or rewrite SQL. Once a migration has been applied or recorded, preserve it and make future schema changes in a new migration. If the restaurant schema already exists without a ledger, stop and manually verify/baseline the database; the runner intentionally refuses to guess its history.

Before considering migration `0002_derived_restaurant_fields.sql`, audit existing timezone data using read-only queries. These checks do not infer a timezone from coordinates or declare `UTC` intentional:

```sql
BEGIN TRANSACTION READ ONLY;

-- Find restaurants whose operating-hours rows disagree.
SELECT restaurant_id, array_agg(DISTINCT timezone ORDER BY timezone) AS timezones
FROM operating_hours
GROUP BY restaurant_id
HAVING COUNT(DISTINCT timezone) > 1;

-- Find stored timezone values PostgreSQL does not recognize.
SELECT DISTINCT hours.timezone
FROM operating_hours AS hours
LEFT JOIN pg_timezone_names AS zones ON zones.name = hours.timezone
WHERE zones.name IS NULL
ORDER BY hours.timezone;

-- Review all stored values and their prevalence, including UTC.
SELECT timezone, COUNT(*) AS hours_rows
FROM operating_hours
GROUP BY timezone
ORDER BY timezone;

-- Review any provenance already recorded for restaurant timezones.
SELECT restaurant_id, source_type, source_name, source_url, source_reference,
       observed_at, verified_at, notes
FROM restaurant_data_provenance
WHERE field_name = 'timezone'
ORDER BY restaurant_id, observed_at;

ROLLBACK;
```

Resolve conflicts with the data owner and review provenance before migration. `0001_initial_schema.sql` declares no database default for `operating_hours.timezone`, but verify how each existing `UTC` value was populated and whether it was explicitly supplied; do not automatically replace it with `Asia/Manila`. Do not apply a migration to a live database until its target data and rollback/recovery procedure have been reviewed.

The schema stores latitude and longitude separately and has a composite B-tree index on `(latitude, longitude)` for scalar filtering.

Restaurant-level source evidence is recorded in `restaurant_data_provenance`, keyed to a restaurant and field. It is separate from the price-source fields on restaurant and menu-item records. Child records—including provenance, menus, hours, photos, reviews, and category assignments—cascade when their parent is deleted; category deletion removes only its assignments.

The current coordinate B-tree is for scalar latitude/longitude filtering, not efficient radius or nearest-neighbor queries. If PostGIS is supported by the selected Neon setup, add a follow-up migration that enables the extension, derives a `geography(Point, 4326)` from the canonical longitude/latitude values, and adds a GiST index for spatial predicates such as `ST_DWithin`.

Budget filtering compares only matching currencies. A known price range matches when it intersects the requested budget interval; ranges crossing a limit are labeled as overlapping rather than fully within budget. Unknown prices and values in another currency remain visible with an explicit unavailable/not-compared label; no exchange rate is inferred.

The map keeps the latest successful and immediately preceding OSM viewport results for marker continuity. Only the latest successful response contributes OSM entries to the result list and viewport counts; older retained markers are visually subdued and labeled, and source references deduplicate overlaps.

## PostgreSQL restaurant API

`api/restaurants.ts` reads the existing schema through a server-only `pg` pool and parameterized, paginated queries. It maps restaurant rows, category assignments, operating hours, photos, and published-review aggregates with the existing database mapper. The endpoint does not run migrations. `DATABASE_URL` is read only by the server API and the manual migration CLI; it must never use a `VITE_` prefix or be imported into React/browser code.

The API accepts only `limit` and `offset`, validates both, and caps each page at 200 records. The browser follows pagination until all records are loaded. Database query failures return a generic service error without logging connection details; the UI falls back to demo fixtures and shows a retryable warning.

The standard `npm run dev` command starts Vite only; use the Vercel development runtime to exercise serverless API routes locally. Configure `DATABASE_URL` in the server runtime or secret manager before using the endpoint. The application does not connect to a database during build or run migrations during startup. The database repository and API tests use mocked query results; no live Neon connection is required for automated tests.
