export type RestaurantId = string;
export type ISODateTime = string;

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export type RestaurantStatus =
  | "active"
  | "inactive"
  | "temporarily_closed";

export type RestaurantOperatingStatus = "open" | "closed" | "unknown";

export type VerificationStatus =
  | "unverified"
  | "pending"
  | "verified"
  | "rejected";

export type RestaurantIconName = "soup" | "beef" | "pizza" | "coffee";

export interface RestaurantCategory {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
}

export interface ContactInformation {
  phone: string | null;
  email: string | null;
  website: string | null;
}

export type PriceSource =
  | "restaurant_menu"
  | "restaurant_owner"
  | "community_report"
  | "development_fixture"
  | "unknown";

export type RestaurantDataProvenanceSourceType =
  | "restaurant_owner"
  | "official_website"
  | "public_directory"
  | "government_record"
  | "community_report"
  | "other";

export type PriceInformation =
  | {
    status: "verified";
    minAmount: number;
    maxAmount: number;
    currency: string;
    source: Exclude<PriceSource, "development_fixture" | "unknown">;
    lastVerifiedAt: ISODateTime;
  }
  | {
    status: "estimate";
    minAmount: number;
    maxAmount: number;
    currency: string;
    source: Exclude<PriceSource, "unknown">;
    lastVerifiedAt: ISODateTime | null;
  }
  | {
    status: "unknown";
    minAmount: null;
    maxAmount: null;
    currency: string;
    source: "unknown";
    lastVerifiedAt: null;
  };

export interface OperatingHours {
  id: string;
  restaurantId: RestaurantId;
  dayOfWeek: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  opensAt: string | null;
  closesAt: string | null;
  isClosed: boolean;
}

export interface RestaurantDataProvenance {
  id: string;
  restaurantId: RestaurantId;
  fieldName: string;
  sourceType: RestaurantDataProvenanceSourceType;
  sourceName: string;
  sourceUrl: string | null;
  sourceReference: string | null;
  observedAt: ISODateTime;
  verifiedAt: ISODateTime | null;
  notes: string | null;
  createdAt: ISODateTime;
}

export interface RestaurantPhoto {
  id: string;
  restaurantId: RestaurantId;
  url: string;
  altText: string;
  attribution: string | null;
  isPrimary: boolean;
  createdAt: ISODateTime;
}

export interface Review {
  id: string;
  restaurantId: RestaurantId;
  displayName: string | null;
  rating: 1 | 2 | 3 | 4 | 5;
  comment: string;
  status: "pending" | "published" | "hidden";
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface Restaurant {
  id: RestaurantId;
  name: string;
  description: string;
  address: string;
  coordinates: Coordinates;
  cuisines: string[];
  categories: RestaurantCategory[];
  contactInformation: ContactInformation;
  status: RestaurantStatus;
  timezone: string | null;
  operatingStatus: RestaurantOperatingStatus;
  verificationStatus: VerificationStatus;
  priceInformation: PriceInformation;
  icon: RestaurantIconName | null;
  rating: number | null;
  reviewCount: number;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export type RestaurantPresentationInput = Omit<Restaurant, "icon">;

export interface Menu {
  id: string;
  restaurantId: RestaurantId;
  name: string;
  description: string;
  status: "draft" | "published" | "archived";
  items: MenuItem[];
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface MenuItem {
  id: string;
  menuId: string;
  name: string;
  description: string;
  price: PriceInformation;
  category: string;
  isAvailable: boolean;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export type RestaurantSearchResult = Restaurant & {
  distanceKm: number | null;
};
