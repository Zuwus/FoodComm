CREATE TABLE restaurants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  description TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL CHECK (length(trim(address)) > 0),
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  cuisines TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  phone TEXT,
  email TEXT,
  website TEXT,
  status TEXT NOT NULL DEFAULT 'inactive'
    CHECK (status IN ('active', 'inactive', 'temporarily_closed')),
  operating_status TEXT NOT NULL DEFAULT 'unknown'
    CHECK (operating_status IN ('open', 'closed', 'unknown')),
  verification_status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (
      verification_status IN ('unverified', 'pending', 'verified', 'rejected')
    ),
  price_status TEXT NOT NULL DEFAULT 'unknown'
    CHECK (price_status IN ('verified', 'estimate', 'unknown')),
  price_min_amount NUMERIC(10, 2),
  price_max_amount NUMERIC(10, 2),
  price_currency CHAR(3) NOT NULL DEFAULT 'PHP',
  price_source TEXT NOT NULL DEFAULT 'unknown'
    CHECK (
      price_source IN (
        'restaurant_menu',
        'restaurant_owner',
        'community_report',
        'development_fixture',
        'unknown'
      )
    ),
  last_verified_at TIMESTAMPTZ,
  rating NUMERIC(2, 1) CHECK (rating BETWEEN 0 AND 5),
  review_count INTEGER NOT NULL DEFAULT 0 CHECK (review_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT restaurants_price_information_check CHECK (
    (
      price_status = 'unknown'
      AND price_min_amount IS NULL
      AND price_max_amount IS NULL
      AND price_source = 'unknown'
      AND last_verified_at IS NULL
    )
    OR (
      price_status = 'estimate'
      AND price_min_amount IS NOT NULL
      AND price_max_amount IS NOT NULL
      AND price_min_amount >= 0
      AND price_max_amount >= price_min_amount
      AND price_source <> 'unknown'
    )
    OR (
      price_status = 'verified'
      AND price_min_amount IS NOT NULL
      AND price_max_amount IS NOT NULL
      AND price_min_amount >= 0
      AND price_max_amount >= price_min_amount
      AND price_source IN (
        'restaurant_menu',
        'restaurant_owner',
        'community_report'
      )
      AND last_verified_at IS NOT NULL
    )
  )
);

CREATE TABLE restaurant_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  slug TEXT NOT NULL UNIQUE
    CHECK (length(trim(slug)) > 0 AND slug = lower(trim(slug))),
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE restaurant_data_provenance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL
    REFERENCES restaurants (id) ON DELETE CASCADE,
  field_name TEXT NOT NULL CHECK (length(trim(field_name)) > 0),
  source_type TEXT NOT NULL
    CHECK (
      source_type IN (
        'restaurant_owner',
        'official_website',
        'public_directory',
        'government_record',
        'community_report',
        'other'
      )
    ),
  source_name TEXT NOT NULL CHECK (length(trim(source_name)) > 0),
  source_url TEXT,
  source_reference TEXT,
  observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  verified_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT restaurant_data_provenance_verified_at_check
    CHECK (verified_at IS NULL OR verified_at >= observed_at)
);
COMMENT ON TABLE restaurant_data_provenance IS
  'Source attribution for restaurant-level fields, separate from menu-item price provenance.';

CREATE TABLE restaurant_category_assignments (
  restaurant_id UUID NOT NULL
    REFERENCES restaurants (id) ON DELETE CASCADE,
  category_id UUID NOT NULL
    REFERENCES restaurant_categories (id) ON DELETE CASCADE,
  PRIMARY KEY (restaurant_id, category_id)
);

CREATE TABLE menus (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL
    REFERENCES restaurants (id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'published', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE menu_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  menu_id UUID NOT NULL REFERENCES menus (id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  price_status TEXT NOT NULL DEFAULT 'unknown'
    CHECK (price_status IN ('verified', 'estimate', 'unknown')),
  price_min_amount NUMERIC(10, 2),
  price_max_amount NUMERIC(10, 2),
  price_currency CHAR(3) NOT NULL DEFAULT 'PHP',
  price_source TEXT NOT NULL DEFAULT 'unknown'
    CHECK (
      price_source IN (
        'restaurant_menu',
        'restaurant_owner',
        'community_report',
        'development_fixture',
        'unknown'
      )
    ),
  last_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT menu_items_price_information_check CHECK (
    (
      price_status = 'unknown'
      AND price_min_amount IS NULL
      AND price_max_amount IS NULL
      AND price_source = 'unknown'
      AND last_verified_at IS NULL
    )
    OR (
      price_status = 'estimate'
      AND price_min_amount IS NOT NULL
      AND price_max_amount IS NOT NULL
      AND price_min_amount >= 0
      AND price_max_amount >= price_min_amount
      AND price_source <> 'unknown'
    )
    OR (
      price_status = 'verified'
      AND price_min_amount IS NOT NULL
      AND price_max_amount IS NOT NULL
      AND price_min_amount >= 0
      AND price_max_amount >= price_min_amount
      AND price_source IN (
        'restaurant_menu',
        'restaurant_owner',
        'community_report'
      )
      AND last_verified_at IS NOT NULL
    )
  )
);

CREATE TABLE operating_hours (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL
    REFERENCES restaurants (id) ON DELETE CASCADE,
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  opens_at TIME,
  closes_at TIME,
  is_closed BOOLEAN NOT NULL DEFAULT FALSE,
  timezone TEXT NOT NULL CHECK (length(trim(timezone)) > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (restaurant_id, day_of_week),
  CONSTRAINT operating_hours_time_check CHECK (
    (is_closed AND opens_at IS NULL AND closes_at IS NULL)
    OR (NOT is_closed AND opens_at IS NOT NULL AND closes_at IS NOT NULL)
  )
);

COMMENT ON TABLE operating_hours IS
  'day_of_week is the local opening day in timezone (0=Sunday through 6=Saturday). If closes_at is less than or equal to opens_at, the closing time falls on the following local calendar day; equal times represent a 24-hour interval. Applications must resolve these local times using the row timezone, including daylight-saving transitions.';
COMMENT ON COLUMN operating_hours.timezone IS
  'IANA time-zone identifier used to interpret opens_at and closes_at; validate identifiers in the server application.';

CREATE TABLE restaurant_photos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL
    REFERENCES restaurants (id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  alt_text TEXT NOT NULL DEFAULT '',
  attribution TEXT,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL
    REFERENCES restaurants (id) ON DELETE CASCADE,
  display_name TEXT,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'published', 'hidden')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX restaurants_status_verification_idx
  ON restaurants (status, verification_status);
CREATE INDEX restaurants_cuisines_idx
  ON restaurants USING GIN (cuisines);
CREATE INDEX restaurants_latitude_longitude_btree_idx
  ON restaurants (latitude, longitude);
COMMENT ON INDEX restaurants_latitude_longitude_btree_idx IS
  'Scalar coordinate index, not a spatial index. A future PostGIS migration can add a geography(Point, 4326) value derived from longitude and latitude and a GiST index for spatial queries.';
CREATE INDEX restaurants_price_range_idx
  ON restaurants (price_min_amount, price_max_amount)
  WHERE price_status <> 'unknown';
CREATE INDEX restaurant_data_provenance_field_history_idx
  ON restaurant_data_provenance (restaurant_id, field_name, observed_at DESC);
CREATE INDEX restaurant_category_assignments_category_idx
  ON restaurant_category_assignments (category_id, restaurant_id);
CREATE INDEX menus_restaurant_status_idx
  ON menus (restaurant_id, status);
CREATE INDEX menu_items_menu_category_idx
  ON menu_items (menu_id, category);
CREATE INDEX menu_items_availability_idx
  ON menu_items (menu_id, is_available);
CREATE INDEX restaurant_photos_order_idx
  ON restaurant_photos (restaurant_id, is_primary DESC, created_at);
CREATE UNIQUE INDEX restaurant_photos_one_primary_idx
  ON restaurant_photos (restaurant_id)
  WHERE is_primary;
CREATE INDEX reviews_restaurant_recent_idx
  ON reviews (restaurant_id, created_at DESC);
CREATE INDEX reviews_restaurant_rating_idx
  ON reviews (restaurant_id, rating);

CREATE FUNCTION set_updated_at() RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER restaurants_set_updated_at
  BEFORE UPDATE ON restaurants
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER restaurant_categories_set_updated_at
  BEFORE UPDATE ON restaurant_categories
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER menus_set_updated_at
  BEFORE UPDATE ON menus
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER menu_items_set_updated_at
  BEFORE UPDATE ON menu_items
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER operating_hours_set_updated_at
  BEFORE UPDATE ON operating_hours
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER reviews_set_updated_at
  BEFORE UPDATE ON reviews
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

