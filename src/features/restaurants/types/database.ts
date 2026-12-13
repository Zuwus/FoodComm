import type {
  PriceInformation,
  PriceSource,
  RestaurantDataProvenanceSourceType,
  RestaurantStatus,
  VerificationStatus,
} from "./index";

export type DatabaseUuid = string;
export type DatabaseTimestamp = string | Date;
export type DatabaseNumeric = string;
export type DatabaseInteger = string;

export interface RestaurantRow {
  id: DatabaseUuid;
  name: string;
  description: string;
  address: string;
  latitude: number;
  longitude: number;
  cuisines: string[];
  phone: string | null;
  email: string | null;
  website: string | null;
  status: Exclude<RestaurantStatus, "unknown">;
  timezone: string | null;
  verification_status: VerificationStatus;
  price_status: PriceInformation["status"];
  price_min_amount: DatabaseNumeric | null;
  price_max_amount: DatabaseNumeric | null;
  price_currency: string;
  price_source: PriceSource;
  last_verified_at: DatabaseTimestamp | null;
  created_at: DatabaseTimestamp;
  updated_at: DatabaseTimestamp;
}

export interface RestaurantCategoryRow {
  id: DatabaseUuid;
  name: string;
  slug: string;
  description: string | null;
  created_at: DatabaseTimestamp;
  updated_at: DatabaseTimestamp;
}

export interface RestaurantCategoryAssignmentRow {
  restaurant_id: DatabaseUuid;
  category_id: DatabaseUuid;
}

export interface MenuRow {
  id: DatabaseUuid;
  restaurant_id: DatabaseUuid;
  name: string;
  description: string;
  status: "draft" | "published" | "archived";
  created_at: DatabaseTimestamp;
  updated_at: DatabaseTimestamp;
}

export interface MenuItemRow {
  id: DatabaseUuid;
  menu_id: DatabaseUuid;
  name: string;
  description: string;
  category: string;
  is_available: boolean;
  price_status: PriceInformation["status"];
  price_min_amount: DatabaseNumeric | null;
  price_max_amount: DatabaseNumeric | null;
  price_currency: string;
  price_source: PriceSource;
  last_verified_at: DatabaseTimestamp | null;
  created_at: DatabaseTimestamp;
  updated_at: DatabaseTimestamp;
}

export interface OperatingHoursRow {
  id: DatabaseUuid;
  restaurant_id: DatabaseUuid;
  day_of_week: number;
  opens_at: string | null;
  closes_at: string | null;
  is_closed: boolean;
  created_at: DatabaseTimestamp;
  updated_at: DatabaseTimestamp;
}

export interface RestaurantPhotoRow {
  id: DatabaseUuid;
  restaurant_id: DatabaseUuid;
  url: string;
  alt_text: string;
  attribution: string | null;
  is_primary: boolean;
  created_at: DatabaseTimestamp;
}

export interface ReviewRow {
  id: DatabaseUuid;
  restaurant_id: DatabaseUuid;
  display_name: string | null;
  rating: number;
  comment: string;
  status: "pending" | "published" | "hidden";
  created_at: DatabaseTimestamp;
  updated_at: DatabaseTimestamp;
}

export interface RestaurantDataProvenanceRow {
  id: DatabaseUuid;
  restaurant_id: DatabaseUuid;
  field_name: string;
  source_type: RestaurantDataProvenanceSourceType;
  source_name: string;
  source_url: string | null;
  source_reference: string | null;
  observed_at: DatabaseTimestamp;
  verified_at: DatabaseTimestamp | null;
  notes: string | null;
  created_at: DatabaseTimestamp;
}

export interface RestaurantReviewAggregateRow {
  restaurant_id: DatabaseUuid;
  rating: DatabaseNumeric | null;
  review_count: DatabaseInteger;
}
