ALTER TABLE restaurants
  ADD COLUMN timezone TEXT,
  ADD CONSTRAINT restaurants_timezone_check
    CHECK (timezone IS NULL OR length(trim(timezone)) > 0);

DO $migration$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM operating_hours
    GROUP BY restaurant_id
    HAVING COUNT(DISTINCT timezone) > 1
  ) THEN
    RAISE EXCEPTION
      'Resolve inconsistent operating-hours time zones before migrating';
  END IF;
END;
$migration$;

UPDATE restaurants AS restaurant
SET timezone = hours.timezone
FROM (
  SELECT restaurant_id, MIN(timezone) AS timezone
  FROM operating_hours
  GROUP BY restaurant_id
  HAVING COUNT(DISTINCT timezone) = 1
) AS hours
WHERE hours.restaurant_id = restaurant.id;

ALTER TABLE operating_hours
  DROP COLUMN timezone;

COMMENT ON COLUMN restaurants.timezone IS
  'IANA time-zone identifier for operating hours; NULL means the zone is unknown and an active restaurant operating status must remain unknown.';
COMMENT ON TABLE operating_hours IS
  'day_of_week is the local opening day in the parent restaurant timezone (0=Sunday through 6=Saturday). If closes_at is less than or equal to opens_at, closing is on the following local calendar day; equal times represent a 24-hour interval. Applications must resolve these times using the restaurant timezone, including daylight-saving transitions.';

ALTER TABLE restaurants
  DROP COLUMN operating_status,
  DROP COLUMN rating,
  DROP COLUMN review_count;

CREATE VIEW restaurant_review_aggregates AS
SELECT
  restaurant.id AS restaurant_id,
  ROUND(AVG(review.rating)::NUMERIC, 1) AS rating,
  COUNT(review.id) AS review_count
FROM restaurants AS restaurant
LEFT JOIN reviews AS review
  ON review.restaurant_id = restaurant.id
  AND review.status = 'published'
GROUP BY restaurant.id;

COMMENT ON VIEW restaurant_review_aggregates IS
  'Rating and count derived only from published reviews; rating is NULL and count is zero when no published reviews exist.';

