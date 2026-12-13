import type { Pool } from "pg";
import { mapRestaurantRow } from "../../features/restaurants/services/restaurantMapper.ts";
import type {
  OperatingHoursRow,
  RestaurantCategoryRow,
  RestaurantDataProvenanceRow,
  RestaurantPhotoRow,
  RestaurantReviewAggregateRow,
  RestaurantRow,
} from "../../features/restaurants/types/database";
import type { Restaurant } from "../../features/restaurants/types/index";
import {
  maxRestaurantOffset,
  maxRestaurantPageSize,
} from "./restaurantPagination.ts";

export interface RestaurantPageOptions {
  limit: number;
  offset: number;
}

interface RestaurantQueryRow extends RestaurantRow {
  aggregate_rating: string | null;
  aggregate_review_count: string;
  categories: RestaurantCategoryRow[];
  operating_hours: OperatingHoursRow[];
  photos: RestaurantPhotoRow[];
  data_provenance: RestaurantDataProvenanceRow[];
}

const restaurantSelectQuery = `
SELECT
  restaurant.*,
  review_aggregate.rating::TEXT AS aggregate_rating,
  review_aggregate.review_count::TEXT AS aggregate_review_count,
  COALESCE((
    SELECT json_agg(row_to_json(category_row) ORDER BY category_row.name)
    FROM (
      SELECT category.id, category.name, category.slug, category.description,
             category.created_at, category.updated_at
      FROM restaurant_category_assignments AS assignment
      JOIN restaurant_categories AS category
        ON category.id = assignment.category_id
      WHERE assignment.restaurant_id = restaurant.id
    ) AS category_row
  ), '[]'::JSON) AS categories,
  COALESCE((
    SELECT json_agg(row_to_json(hours_row) ORDER BY hours_row.day_of_week)
    FROM (
      SELECT id, restaurant_id, day_of_week, opens_at::TEXT AS opens_at,
             closes_at::TEXT AS closes_at, is_closed, created_at, updated_at
      FROM operating_hours
      WHERE restaurant_id = restaurant.id
    ) AS hours_row
  ), '[]'::JSON) AS operating_hours,
  COALESCE((
    SELECT json_agg(
      row_to_json(photo_row)
      ORDER BY photo_row.is_primary DESC, photo_row.created_at
    )
    FROM (
      SELECT id, restaurant_id, url, alt_text, attribution, is_primary,
             created_at
      FROM restaurant_photos
      WHERE restaurant_id = restaurant.id
    ) AS photo_row
  ), '[]'::JSON) AS photos,
  COALESCE((
    SELECT json_agg(
      row_to_json(provenance_row)
      ORDER BY provenance_row.field_name, provenance_row.observed_at DESC
    )
    FROM (
      SELECT id, restaurant_id, field_name, source_type, source_name,
             source_url, source_reference, observed_at, verified_at, notes,
             created_at
      FROM restaurant_data_provenance
      WHERE restaurant_id = restaurant.id
    ) AS provenance_row
  ), '[]'::JSON) AS data_provenance
FROM restaurants AS restaurant
JOIN restaurant_review_aggregates AS review_aggregate
  ON review_aggregate.restaurant_id = restaurant.id
WHERE restaurant.status IN ('active', 'temporarily_closed')
  AND restaurant.verification_status <> 'rejected'
ORDER BY restaurant.name, restaurant.id
LIMIT $1 OFFSET $2
`;

function validatePageOptions({ limit, offset }: RestaurantPageOptions): void {
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > maxRestaurantPageSize
  ) {
    throw new RangeError(
      `Restaurant page size must be from 1 to ${maxRestaurantPageSize}.`,
    );
  }
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > maxRestaurantOffset
  ) {
    throw new RangeError(
      `Restaurant offset must be from 0 to ${maxRestaurantOffset}.`,
    );
  }
}

export class PostgresRestaurantRepository {
  private readonly pool: Pick<Pool, "query">;

  constructor(pool: Pick<Pool, "query">) {
    this.pool = pool;
  }

  async getRestaurants(
    options: RestaurantPageOptions,
  ): Promise<Restaurant[]> {
    validatePageOptions(options);
    const { rows } = await this.pool.query<RestaurantQueryRow>(
      restaurantSelectQuery,
      [options.limit, options.offset],
    );

    return rows.map((row) => {
      const {
        aggregate_rating,
        aggregate_review_count,
        categories,
        operating_hours,
        photos,
        data_provenance,
        ...restaurant
      } = row;

      const reviewAggregate: RestaurantReviewAggregateRow = {
        restaurant_id: restaurant.id,
        rating: aggregate_rating,
        review_count: aggregate_review_count,
      };

      return mapRestaurantRow({
        restaurant,
        categories,
        operatingHours: operating_hours,
        reviewAggregate,
        photos,
        dataProvenance: data_provenance,
      });
    });
  }
}
