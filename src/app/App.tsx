import {
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
  useCallback,
  useEffect,
  useState,
} from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  Beef,
  ChevronDown,
  ChevronUp,
  Clock3,
  Coffee,
  Filter,
  LocateFixed,
  MapPin,
  Moon,
  Navigation,
  Pizza,
  Search,
  Soup,
  Star,
  Sun,
  Utensils,
  Wallet,
  X,
} from "lucide-react";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  combineRestaurantSources,
  developmentRestaurantRepository,
  loadRestaurantsWithFallback,
  restaurantRepository,
  queryRestaurantCollection,
  type RestaurantSearchFilters,
  type RestaurantSortField,
} from "../features/restaurants/services/restaurantRepository";
import {
  initialOpenStreetMapViewportState,
  rejectOpenStreetMapViewportRequest,
  resetOpenStreetMapViewportState,
  resolveOpenStreetMapViewportRequest,
  startOpenStreetMapViewportRequest,
} from "../features/restaurants/services/openStreetMapViewport";
import {
  getRestaurantSelectionZoom,
} from "../features/restaurants/services/restaurantMapNavigation";
import {
  formatReviewSummary,
  getRestaurantDescription,
  getRestaurantImage,
} from "../features/restaurants/services/restaurantPresentation";
import { getRestaurantBudgetStatus } from "../features/restaurants/services/restaurantPriceFilter";
import {
  fetchOpenStreetMapPlaces,
  type PlacesBounds,
} from "../features/restaurants/services/openStreetMapPlaces";
import type {
  Coordinates,
  Menu,
  MenuItem,
  PriceInformation,
  Restaurant,
  RestaurantIconName,
  RestaurantSearchResult,
} from "../features/restaurants/types";
import "../styles/App.css";

function createOrbitPath(
  radiusX: number,
  radiusY: number,
  startAngle: number,
) {
  const steps = 36;
  const keyframes = Array.from({ length: steps + 1 }, (_, index) => {
    const angle = ((startAngle + (index / steps) * 360) * Math.PI) / 180;

    return {
      x: Math.cos(angle) * radiusX,
      y: Math.sin(angle) * radiusY,
    };
  });

  return {
    x: keyframes.map(({ x }) => x),
    y: keyframes.map(({ y }) => y),
  };
}

const orbitFoods = [
  {
    emoji: "🍕",
    orbitDuration: 40,
    path: createOrbitPath(338, 92, -90),
    delay: 0,
    duration: 5.8,
    drift: 3,
    rotation: 2,
    minOpacity: 0.72,
    maxOpacity: 0.96,
    scale: 0.04,
  },
  {
    emoji: "🍜",
    orbitDuration: 43,
    path: createOrbitPath(350, 96, -15),
    delay: 1.1,
    duration: 6.6,
    drift: 4,
    rotation: 2.5,
    minOpacity: 0.64,
    maxOpacity: 0.94,
    scale: 0.05,
  },
  {
    emoji: "🍔",
    orbitDuration: 39,
    path: createOrbitPath(330, 90, 58),
    delay: 2,
    duration: 7.2,
    drift: 3,
    rotation: 1.8,
    minOpacity: 0.7,
    maxOpacity: 0.98,
    scale: 0.04,
  },
  {
    emoji: "🥐",
    orbitDuration: 45,
    path: createOrbitPath(355, 88, 151),
    delay: 0.6,
    duration: 6.2,
    drift: 4,
    rotation: 2.2,
    minOpacity: 0.66,
    maxOpacity: 0.95,
    scale: 0.05,
  },
  {
    emoji: "☕",
    orbitDuration: 42,
    path: createOrbitPath(342, 90, 222),
    delay: 1.6,
    duration: 7.6,
    drift: 3,
    rotation: 1.7,
    minOpacity: 0.72,
    maxOpacity: 0.97,
    scale: 0.04,
  },
] as const;

const DEFAULT_MAP_CENTER: [number, number] = [7.1907, 125.4553];

function getMapPosition({ latitude, longitude }: Coordinates): [number, number] {
  return [latitude, longitude];
}

function formatPrice(price: PriceInformation): string {
  if (price.status === "unknown") return "Price unavailable";

  const formatAmount = (amount: number) =>
    new Intl.NumberFormat("en-PH", {
      style: "currency",
      currency: price.currency,
      maximumFractionDigits: 0,
    }).format(amount);

  const minimum = formatAmount(price.minAmount);
  const maximum = formatAmount(price.maxAmount);

  return minimum === maximum ? minimum : `${minimum}–${maximum}`;
}

function formatDistance(distanceKm: number | null): string {
  if (distanceKm === null) return "Distance unavailable";
  if (distanceKm < 0.1) return "<0.1 km";

  return `${distanceKm.toFixed(1)} km`;
}

function formatRestaurantCategory(restaurant: Restaurant): string {
  return restaurant.categories.map((category) => category.name).join(" ") ||
    "Food venue";
}

function displayRestaurantName(name: string | null): string {
  return name ?? "Unnamed place";
}

function getOsmReferenceKey(reference: {
  osmId: number;
  osmType: string;
}): string {
  return `${reference.osmType}/${reference.osmId}`;
}

function getRestaurantIcon(restaurant: Restaurant): RestaurantIconName | null {
  if (restaurant.icon) return restaurant.icon;
  const description = [
    ...restaurant.cuisines,
    ...restaurant.categories.map((category) => category.name),
  ].join(" ").toLocaleLowerCase();

  if (/\b(pizza|italian)\b/.test(description)) return "pizza";
  if (/\b(cafe|coffee|café)\b/.test(description)) return "coffee";
  if (/\b(beef|burger|steak|grill)\b/.test(description)) return "beef";
  if (/\b(soup|ramen|noodle|pho)\b/.test(description)) return "soup";
  return null;
}

function getSafeExternalUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(
      /^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : `https://${value}`,
    );
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

function getRestaurantSourceLabel(restaurant: Restaurant): string {
  switch (restaurant.source.kind) {
    case "fixture":
      return "Fictional demo";
    case "openstreetmap":
      return "OpenStreetMap";
    case "database":
      return "FoodComm";
  }
}

function groupMenuItems(items: MenuItem[]): [string, MenuItem[]][] {
  const groups = new Map<string, MenuItem[]>();
  for (const item of items) {
    const category = item.category.trim() || "Other";
    const group = groups.get(category) ?? [];
    group.push(item);
    groups.set(category, group);
  }
  return [...groups.entries()];
}

function formatOperatingStatus(status: Restaurant["operatingStatus"]): string {
  if (status === "unknown") return "Hours unavailable";

  return status === "open" ? "Open" : "Closed";
}

function formatPriceStatus(price: PriceInformation): string {
  if (price.status === "unknown") return "Unavailable";
  return price.status === "estimate" ? "Estimated" : "Verified";
}

function formatRestaurantPrice(
  restaurant: Restaurant,
  budget: RestaurantSearchFilters["budget"],
): string {
  const price = restaurant.priceInformation;
  if (price.status === "unknown") return "Price unavailable";

  const priceLabel = `${formatPrice(price)} · ${formatPriceStatus(price)}`;
  if (!budget) return priceLabel;

  const comparison = getRestaurantBudgetStatus(price, budget);
  if (comparison === "currency-mismatch") {
    return `${priceLabel} · Not compared with ${budget.currency} budget`;
  }
  if (comparison === "range-overlaps-budget") {
    return `${priceLabel} · Range overlaps budget`;
  }
  return `${priceLabel} · Within budget`;
}

function formatRestaurantStatus(restaurant: Restaurant): string {
  if (restaurant.operatingStatus !== "unknown") {
    return formatOperatingStatus(restaurant.operatingStatus);
  }
  return restaurant.openingHours ? "Schedule listed" : "Hours unavailable";
}

function quantizeMapBounds(bounds: PlacesBounds): PlacesBounds {
  const precision = 1000;
  return {
    south: Math.floor(bounds.south * precision) / precision,
    west: Math.floor(bounds.west * precision) / precision,
    north: Math.ceil(bounds.north * precision) / precision,
    east: Math.ceil(bounds.east * precision) / precision,
  };
}

function mapBoundsKey(bounds: PlacesBounds): string {
  return `${bounds.south},${bounds.west},${bounds.north},${bounds.east}`;
}

const mapBoundsDebounceMs = 250;

function isRestaurantSortField(value: string): value is RestaurantSortField {
  return ["rating", "price", "distance", "reviewCount"].includes(value);
}

/* =========================================
   FOOD ICONS
========================================= */

const foodIcons = {
  soup: Soup,
  beef: Beef,
  pizza: Pizza,
  coffee: Coffee,
};

function FoodIllustration({
  type,
  size = 54,
}: {
  type: RestaurantIconName | null;
  size?: number;
}) {
  const Icon = type ? foodIcons[type] : Utensils;

  return <Icon size={size} strokeWidth={1.5} />;
}

/* =========================================
   MAP MARKERS
========================================= */

const createRestaurantIcon = (selected: boolean, fromOpenStreetMap: boolean) =>
  L.divIcon({
    className: "restaurant-marker-wrapper",
    html: `
      <div class="restaurant-marker ${selected ? "selected" : ""} ${fromOpenStreetMap ? "from-osm" : ""}">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="21"
          height="21"
          viewBox="0 0 24 24"
          fill="none"
          stroke="white"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M3 2v7a3 3 0 0 0 6 0V2"/>
          <path d="M6 2v20"/>
          <path d="M19 2v20"/>
          <path d="M19 2c-3 2-4 5-4 9h4"/>
        </svg>
      </div>
    `,
    iconSize: [42, 42],
    iconAnchor: [21, 21],
  });

/* =========================================
   MAP CONTROLLER
========================================= */

function MapController({
  center,
}: {
  center: [number, number];
}) {
  const map = useMap();

  useEffect(() => {
    map.invalidateSize();
    map.flyTo(center, getRestaurantSelectionZoom(map.getZoom()), {
      duration: 1.2,
    });
  }, [center, map]);

  return null;
}

function MapBoundsReporter({
  onBoundsChange,
}: {
  onBoundsChange: (bounds: PlacesBounds) => void;
}) {
  const map = useMap();

  useEffect(() => {
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const reportBounds = () => {
      const bounds = map.getBounds();
      const currentBounds = {
        south: bounds.getSouth(),
        west: bounds.getWest(),
        north: bounds.getNorth(),
        east: bounds.getEast(),
      };

      if (debounceTimer !== null) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        onBoundsChange(currentBounds);
      }, mapBoundsDebounceMs);
    };

    reportBounds();
    map.on("moveend", reportBounds);
    return () => {
      map.off("moveend", reportBounds);
      if (debounceTimer !== null) clearTimeout(debounceTimer);
    };
  }, [map, onBoundsChange]);

  return null;
}

/* =========================================
   MAIN APP
========================================= */

function App() {
  const [dark, setDark] = useState(false);
  const [query, setQuery] = useState("");
  const [mapOpen, setMapOpen] = useState(false);
  const [mapQuery, setMapQuery] = useState("");
  const shouldReduceMotion = useReducedMotion();

  const [selectedRestaurantId, setSelectedRestaurantId] = useState<
    string | null
  >(null);

  const [detailExpanded, setDetailExpanded] = useState(true);

  const [mapCenter, setMapCenter] = useState<[number, number]>(
    DEFAULT_MAP_CENTER,
  );
  const [searchCenter, setSearchCenter] = useState<Coordinates>({
    latitude: DEFAULT_MAP_CENTER[0],
    longitude: DEFAULT_MAP_CENTER[1],
  });
  const [restaurantRequestVersion, setRestaurantRequestVersion] = useState(0);
  const [restaurantResponse, setRestaurantResponse] = useState<{
    requestVersion: number;
    results: RestaurantSearchResult[];
    error: string | null;
  } | null>(null);
  const [mapBounds, setMapBounds] = useState<PlacesBounds | null>(null);
  const [placesRetryVersion, setPlacesRetryVersion] = useState(0);
  const [placesViewportState, setPlacesViewportState] = useState(
    initialOpenStreetMapViewportState,
  );
  const [selectedCuisines, setSelectedCuisines] = useState<string[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [maximumBudget, setMaximumBudget] = useState("any");
  const [maximumDistance, setMaximumDistance] = useState("any");
  const [sortBy, setSortBy] = useState<RestaurantSortField>("distance");
  const [menuResponse, setMenuResponse] = useState<{
    restaurantId: string;
    menus: Menu[];
    error: string | null;
  } | null>(null);

  const [locationMessage, setLocationMessage] = useState("");

  const [revealOrigin, setRevealOrigin] = useState({
    x: 0,
    y: 0,
  });

  const onMapBoundsChange = useCallback((bounds: PlacesBounds) => {
    const quantizedBounds = quantizeMapBounds(bounds);
    const nextBoundsKey = mapBoundsKey(quantizedBounds);
    if (!mapBounds || mapBoundsKey(mapBounds) !== nextBoundsKey) {
      setMapBounds(quantizedBounds);
      setPlacesViewportState((state) =>
        startOpenStreetMapViewportRequest(
          state,
          `${nextBoundsKey}:${placesRetryVersion}`,
        )
      );
    }

    const center = {
      latitude: (quantizedBounds.south + quantizedBounds.north) / 2,
      longitude: (quantizedBounds.west + quantizedBounds.east) / 2,
    };
    setSearchCenter((currentCenter) =>
      center.latitude === currentCenter.latitude &&
        center.longitude === currentCenter.longitude
        ? currentCenter
        : center
    );
  }, [mapBounds, placesRetryVersion]);

  const placesRequestKey = mapBounds
    ? `${mapBoundsKey(mapBounds)}:${placesRetryVersion}`
    : null;

  useEffect(() => {
    let isCurrentRequest = true;
    void loadRestaurantsWithFallback(
      restaurantRepository,
      developmentRestaurantRepository,
    )
      .then(({ results, error, warning }) => {
        if (isCurrentRequest) {
          if (error) {
            console.error(
              "Failed to load FoodComm restaurant records; showing demo listings.",
              error,
            );
          }
          setRestaurantResponse({
            requestVersion: restaurantRequestVersion,
            results,
            error: warning,
          });
        }
      })
      .catch((error: unknown) => {
        if (!isCurrentRequest) return;

        console.error(
          "Failed to load restaurant records and demo fallback.",
          error,
        );

        setRestaurantResponse({
          requestVersion: restaurantRequestVersion,
          results: [],
          error: "Restaurant records and demo listings could not be loaded.",
        });
      });

    return () => {
      isCurrentRequest = false;
    };
  }, [restaurantRequestVersion]);

  useEffect(() => {
    if (!mapOpen || !mapBounds || !placesRequestKey) return;

    const controller = new AbortController();
    void fetchOpenStreetMapPlaces(mapBounds, controller.signal)
      .then((results) => {
        if (controller.signal.aborted) return;
        setPlacesViewportState((state) =>
          resolveOpenStreetMapViewportRequest(
            state,
            placesRequestKey,
            results,
            controller.signal,
          )
        );
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        console.error("Failed to load OpenStreetMap places.", error);
        const message = error instanceof Error
            ? error.message
            : "OpenStreetMap places could not be loaded.";
        setPlacesViewportState((state) =>
          rejectOpenStreetMapViewportRequest(
            state,
            placesRequestKey,
            message,
            controller.signal,
          )
        );
      });

    return () => controller.abort();
  }, [mapBounds, mapOpen, placesRequestKey]);

  useEffect(() => {
    if (!selectedRestaurantId) return;

    let isCurrentRequest = true;

    void restaurantRepository
      .getMenusForRestaurant(selectedRestaurantId)
      .then((menus) => {
        if (isCurrentRequest) {
          setMenuResponse({
            restaurantId: selectedRestaurantId,
            menus,
            error: null,
          });
        }
      })
      .catch((error: unknown) => {
        if (!isCurrentRequest) return;

        console.error("Failed to load restaurant menu.", error);

        setMenuResponse({
          restaurantId: selectedRestaurantId,
          menus: [],
          error: "This restaurant's menu could not be loaded.",
        });
      });

    return () => {
      isCurrentRequest = false;
    };
  }, [selectedRestaurantId]);

  const hasCurrentRestaurantResponse =
    restaurantResponse?.requestVersion === restaurantRequestVersion;
  const repositoryRestaurants = hasCurrentRestaurantResponse
    ? restaurantResponse.results
    : [];
  const fixtureError = hasCurrentRestaurantResponse
    ? restaurantResponse.error
    : null;
  const isLoadingRestaurantRecords = !hasCurrentRestaurantResponse;
  const hasCurrentPlacesResponse = placesRequestKey !== null &&
    placesViewportState.requestKey === placesRequestKey &&
    (placesViewportState.status === "success" ||
      placesViewportState.status === "error");
  const openStreetMapRestaurants =
    hasCurrentPlacesResponse && placesViewportState.status === "success"
    ? placesViewportState.currentResults
    : [];
  const placesError =
    hasCurrentPlacesResponse && placesViewportState.status === "error"
      ? placesViewportState.error
      : null;
  const isLoadingPlaces = mapOpen &&
    (mapBounds === null || placesViewportState.requestKey !== placesRequestKey ||
      placesViewportState.status === "loading");
  const databaseRestaurants = repositoryRestaurants.filter(
    (restaurant) => restaurant.source.kind === "database",
  );
  const fixtureRestaurants = repositoryRestaurants.filter(
    (restaurant) => restaurant.source.kind === "fixture",
  );
  const allRestaurants = combineRestaurantSources(
    databaseRestaurants,
    openStreetMapRestaurants,
    fixtureRestaurants,
  );
  const allMapRestaurants = combineRestaurantSources(
    databaseRestaurants,
    placesViewportState.mapResults,
    fixtureRestaurants,
  );
  const availableCuisines = Array.from(
    new Set([
      ...allRestaurants.flatMap((restaurant) => restaurant.cuisines),
      ...selectedCuisines,
    ]),
  ).sort((first, second) => first.localeCompare(second));
  const availableCategories = Array.from(
    new Map(
      allRestaurants.flatMap((restaurant) =>
        restaurant.categories.map((category) => [category.id, category] as const)
      ),
    ).values(),
  ).sort((first, second) => first.name.localeCompare(second.name));
  const filters: RestaurantSearchFilters = {
    cuisines: selectedCuisines,
    categoryIds: selectedCategories,
    budget: maximumBudget === "any"
      ? undefined
      : { maximum: Number(maximumBudget), currency: "PHP" },
    center: searchCenter,
    maxDistanceKm: maximumDistance === "any"
      ? undefined
      : Number(maximumDistance),
    sort: { by: sortBy },
  };
  const visibleRestaurants = queryRestaurantCollection(
    allRestaurants,
    filters,
    mapQuery,
  );
  const visibleMapRestaurants = queryRestaurantCollection(
    allMapRestaurants,
    filters,
    mapQuery,
  );
  const visibleFixtureCount = visibleRestaurants.filter(
    (restaurant) => restaurant.source.kind === "fixture",
  ).length;
  const visibleDatabaseCount = visibleRestaurants.filter(
    (restaurant) => restaurant.source.kind === "database",
  ).length;
  const visibleOsmCount = visibleRestaurants.filter(
    (restaurant) => restaurant.source.kind === "openstreetmap",
  ).length;
  const hasCurrentMenuResponse =
    selectedRestaurantId !== null &&
    menuResponse?.restaurantId === selectedRestaurantId;
  const selectedRestaurantMenus = hasCurrentMenuResponse
    ? menuResponse.menus
    : [];
  const menuError = hasCurrentMenuResponse ? menuResponse.error : null;
  const isLoadingMenus = selectedRestaurantId !== null &&
    !hasCurrentMenuResponse;

  /* =========================================
     OPEN MAP
  ========================================= */

  const openMap = (x: number, y: number, searchTerm = "") => {
    setRevealOrigin({ x, y });
    setMapQuery(searchTerm.trim());
    setSelectedRestaurantId(null);
    setMapBounds(null);
    setPlacesViewportState(resetOpenStreetMapViewportState());
    setDetailExpanded(true);
    setMapOpen(true);
  };

  /* =========================================
     SEARCH
  ========================================= */

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!query.trim()) return;

    const submitter = (event.nativeEvent as SubmitEvent)
      .submitter as HTMLElement | null;

    const rect = submitter?.getBoundingClientRect();

    openMap(
      rect ? rect.left + rect.width / 2 : window.innerWidth / 2,
      rect ? rect.top + rect.height / 2 : window.innerHeight / 2,
      query,
    );
  };

  const handleExplore = (event: ReactMouseEvent<HTMLButtonElement>) => {
    openMap(event.clientX, event.clientY);
  };

  /* =========================================
     USER LOCATION
  ========================================= */

  const findMyLocation = () => {
    if (!navigator.geolocation) {
      setLocationMessage(
        "Location services are not supported by this browser.",
      );
      return;
    }

    setLocationMessage("Requesting your location...");

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const coordinates = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        };

        setMapCenter(getMapPosition(coordinates));
        setSearchCenter(coordinates);

        setSelectedRestaurantId(null);
        setDetailExpanded(false);

        setLocationMessage("Your location has been updated.");
      },
      () => {
        setLocationMessage(
          "We could not access your location. Check your browser permissions.",
        );
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  /* =========================================
     FILTER RESTAURANTS
  ========================================= */

  const selectedRestaurant = visibleRestaurants.find(
    (restaurant) => restaurant.id === selectedRestaurantId,
  ) ?? visibleMapRestaurants.find(
    (restaurant) => restaurant.id === selectedRestaurantId,
  ) ?? null;
  const selectedRestaurantImage = selectedRestaurant
    ? getRestaurantImage(selectedRestaurant)
    : null;
  const selectedRestaurantImageUrl = selectedRestaurantImage?.url ?? null;
  const currentOsmReferenceKeys = new Set(
    openStreetMapRestaurants.flatMap((restaurant) =>
      restaurant.source.kind === "openstreetmap"
        ? restaurant.source.sourceReferences.map(getOsmReferenceKey)
        : []
    ),
  );
  const selectedRestaurantIsRetained =
    selectedRestaurant?.source.kind === "openstreetmap" &&
    !selectedRestaurant.source.sourceReferences.some((reference) =>
      currentOsmReferenceKeys.has(getOsmReferenceKey(reference))
    );
  const selectedWebsiteUrl = selectedRestaurant
    ? getSafeExternalUrl(selectedRestaurant.contactInformation.website)
    : null;
  const selectedOsmCopyrightUrl =
    selectedRestaurant?.source.kind === "openstreetmap"
      ? getSafeExternalUrl(selectedRestaurant.source.copyrightUrl)
      : null;
  const selectedOsmUrl = selectedRestaurant?.source.kind === "openstreetmap"
    ? getSafeExternalUrl(selectedRestaurant.source.url)
    : null;
  const selectedMenuItems = selectedRestaurantMenus.flatMap(
    (menu) => menu.items,
  );

  const selectRestaurant = (restaurant: RestaurantSearchResult) => {
    setSelectedRestaurantId(restaurant.id);
    setDetailExpanded(true);
    setMapCenter(getMapPosition(restaurant.coordinates));
  };

  const retryOpenStreetMapPlaces = () => {
    const nextVersion = placesRetryVersion + 1;
    if (mapBounds) {
      setPlacesViewportState((state) =>
        startOpenStreetMapViewportRequest(
          state,
          `${mapBoundsKey(mapBounds)}:${nextVersion}`,
        )
      );
    }
    setPlacesRetryVersion(nextVersion);
  };

  /* =========================================
     RENDER
  ========================================= */

  return (
    <main className={dark ? "app dark" : "app"}>
      {/* TOP BAR */}

      <div className="top-bar">
        <a className="brand" href="/">
          foodcomm<span className="brand-period">.</span>
        </a>

        <button
          className="theme-toggle"
          onClick={() => setDark(!dark)}
          aria-label="Toggle color theme"
        >
          {dark ? <Sun size={19} /> : <Moon size={19} />}
        </button>
      </div>

      {/* HOMEPAGE */}

      <section className="hero" id="discover">
        <div className="hero-content">
          <div className="hero-title">
            <div className="food-field" aria-hidden="true">
              {orbitFoods.map(
                ({
                  emoji,
                  orbitDuration,
                  path,
                  delay,
                  duration,
                  drift,
                  rotation,
                  minOpacity,
                  maxOpacity,
                  scale,
                }) => (
                  <motion.span
                    key={emoji}
                    className="orbit-food"
                    initial={{ x: path.x[0], y: path.y[0] }}
                    animate={
                      shouldReduceMotion
                        ? { x: path.x[0], y: path.y[0] }
                        : { x: path.x, y: path.y }
                    }
                    transition={
                      shouldReduceMotion
                        ? { duration: 0 }
                        : {
                          x: {
                            duration: orbitDuration,
                            repeat: Infinity,
                            ease: "linear",
                          },
                          y: {
                            duration: orbitDuration,
                            repeat: Infinity,
                            ease: "linear",
                          },
                        }
                    }
                  >
                    <motion.span
                      animate={
                        shouldReduceMotion
                          ? {}
                          : {
                            y: [0, -drift, 0],
                            rotate: [0, rotation, 0],
                            opacity: [minOpacity, maxOpacity, minOpacity],
                            scale: [1 - scale, 1 + scale, 1 - scale],
                          }
                      }
                      transition={{
                        duration,
                        delay,
                        repeat: Infinity,
                        ease: "easeInOut",
                      }}
                    >
                      {emoji}
                    </motion.span>
                  </motion.span>
                ),
              )}
            </div>
            <h1>
              What are you
              <br />
              craving <span>today?</span>
            </h1>
          </div>

          <p className="hero-description">
            Discover great food around you. Find something delicious that fits
            your budget.
          </p>

          <form className="search-box" onSubmit={handleSearch}>
            <Search size={21} />

            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Try “ramen”, “pizza”, or anything..."
              aria-label="Search for food"
            />

            <button type="submit">
              Find my food <ArrowRight size={17} />
            </button>
          </form>

          <div className="hero-note">
            <MapPin size={15} />
            Discover food around your location
          </div>
        </div>
      </section>

      {/* EXPLORE SECTION */}

      <section className="explore-section" id="explore">
        <div className="explore-card">
          <div className="explore-copy">
            <h2>Not sure what to eat?</h2>

            <p>
              Explore nearby restaurants and let the map guide you.
            </p>

            <button
              className="explore-button"
              onClick={handleExplore}
            >
              Explore the map <ArrowRight size={17} />
            </button>
          </div>

          <div className="map-illustration" aria-hidden="true">
            <div className="map-road road-one" />
            <div className="map-road road-two" />
            <div className="map-road road-three" />

            <div className="map-pin">
              <MapPin size={27} />
            </div>

            <span className="map-food">
              <Soup size={25} strokeWidth={1.6} />
            </span>

            <span className="map-food map-food-two">
              <Beef size={25} strokeWidth={1.6} />
            </span>
          </div>
        </div>
      </section>

      {/* FULL-SCREEN MAP */}

      <AnimatePresence>
        {mapOpen && (
          <motion.section
            className="map-screen"
            aria-label="FoodComm restaurant map"
            initial={{
              clipPath:
                `circle(0px at ${revealOrigin.x}px ${revealOrigin.y}px)`,
            }}
            animate={{
              clipPath:
                `circle(200vmax at ${revealOrigin.x}px ${revealOrigin.y}px)`,
            }}
            exit={{
              clipPath:
                `circle(0px at ${revealOrigin.x}px ${revealOrigin.y}px)`,
            }}
            transition={{
              clipPath: {
                duration: 1.35,
                ease: [0.22, 1, 0.36, 1],
              },
            }}
          >
            {/* MAP HEADER */}

            <div className="map-screen-header">
              <button
                className="map-back-button"
                onClick={() => setMapOpen(false)}
                aria-label="Return to homepage"
              >
                <X size={20} />
              </button>

              <label className="map-search-summary">
                <Search size={17} />
                <input
                  value={mapQuery}
                  onChange={(event) => setMapQuery(event.target.value)}
                  placeholder="Search restaurants or cuisine"
                  aria-label="Search places or cuisine in this map view"
                />
                {mapQuery && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setMapQuery("")}
                  >
                    <X size={15} />
                  </button>
                )}
              </label>

              <button
                className="map-location-button"
                onClick={findMyLocation}
                aria-label="Find my location"
              >
                <LocateFixed size={19} />
              </button>
            </div>

            <div className="map-results-count">
              {visibleRestaurants.length}{" "}
              {visibleRestaurants.length === 1 ? "place" : "places"}
              {" · "}
              {visibleOsmCount} OpenStreetMap
              {" · "}
              {visibleDatabaseCount} FoodComm
              {" · "}
              {visibleFixtureCount} demo
              {mapQuery ? ` matching "${mapQuery}"` : " in this view"}
            </div>

            {/* MAP WORKSPACE */}

            <div className="map-workspace">
              {/* RESTAURANT RESULTS */}

              <aside className="restaurant-results-panel">
                <div className="results-panel-heading">
                  <div>
                    <span className="results-eyebrow">DISCOVER</span>
                    <h2>Nearby places</h2>
                  </div>

                  <span className="results-total">
                    {visibleRestaurants.length}
                  </span>
                </div>

                <div className="map-filters">
                  <div className="map-filter-row">
                    <details className="map-filter">
                      <summary>
                        <Filter size={13} />
                        Cuisine
                        {selectedCuisines.length > 0 &&
                          ` (${selectedCuisines.length})`}
                      </summary>
                      <div className="map-filter-options">
                        {availableCuisines.length > 0
                          ? availableCuisines.map((cuisine) => (
                            <label key={cuisine}>
                              <input
                                type="checkbox"
                                checked={selectedCuisines.includes(cuisine)}
                                onChange={() =>
                                  setSelectedCuisines((current) =>
                                    current.includes(cuisine)
                                      ? current.filter((value) =>
                                        value !== cuisine
                                      )
                                      : [...current, cuisine]
                                  )}
                              />
                              <span>{cuisine}</span>
                            </label>
                          ))
                          : <p>No cuisines listed in this view.</p>}
                      </div>
                    </details>

                    <details className="map-filter">
                      <summary>
                        Category
                        {selectedCategories.length > 0 &&
                          ` (${selectedCategories.length})`}
                      </summary>
                      <div className="map-filter-options">
                        {availableCategories.length > 0
                          ? availableCategories.map((category) => (
                            <label key={category.id}>
                              <input
                                type="checkbox"
                                checked={selectedCategories.includes(
                                  category.id,
                                )}
                                onChange={() =>
                                  setSelectedCategories((current) =>
                                    current.includes(category.id)
                                      ? current.filter((value) =>
                                        value !== category.id
                                      )
                                      : [...current, category.id]
                                  )}
                              />
                              <span>{category.name}</span>
                            </label>
                          ))
                          : <p>No categories listed in this view.</p>}
                      </div>
                    </details>

                    <label className="map-filter-select">
                      <span>Budget</span>
                      <select
                        value={maximumBudget}
                        onChange={(event) =>
                          setMaximumBudget(event.target.value)}
                        aria-label="Maximum budget"
                      >
                        <option value="any">Any</option>
                        <option value="300">Up to ₱300</option>
                        <option value="600">Up to ₱600</option>
                        <option value="1000">Up to ₱1,000</option>
                        <option value="2000">Up to ₱2,000</option>
                      </select>
                    </label>

                    <label className="map-filter-select">
                      <span>Distance</span>
                      <select
                        value={maximumDistance}
                        onChange={(event) =>
                          setMaximumDistance(event.target.value)}
                        aria-label="Maximum distance"
                      >
                        <option value="any">Any</option>
                        <option value="1">Within 1 km</option>
                        <option value="3">Within 3 km</option>
                        <option value="5">Within 5 km</option>
                        <option value="10">Within 10 km</option>
                      </select>
                    </label>

                    <label className="map-filter-select map-sort-select">
                      <span>Sort by</span>
                      <select
                        value={sortBy}
                        onChange={(event) => {
                          if (isRestaurantSortField(event.target.value)) {
                            setSortBy(event.target.value);
                          }
                        }}
                        aria-label="Sort places"
                      >
                        <option value="distance">Distance</option>
                        <option value="rating">Rating</option>
                        <option value="price">Price</option>
                        <option value="reviewCount">Review count</option>
                      </select>
                    </label>

                    {(selectedCuisines.length > 0 ||
                      selectedCategories.length > 0 ||
                      maximumBudget !== "any" ||
                      maximumDistance !== "any") && (
                      <button
                        type="button"
                        className="map-filter-clear"
                        onClick={() => {
                          setSelectedCuisines([]);
                          setSelectedCategories([]);
                          setMaximumBudget("any");
                          setMaximumDistance("any");
                        }}
                      >
                        Clear filters
                      </button>
                    )}
                  </div>
                </div>

                <div className="map-data-status" aria-live="polite">
                  {isLoadingRestaurantRecords && (
                    <p>Loading FoodComm restaurant records…</p>
                  )}
                  {isLoadingPlaces && (
                    <p>Searching OpenStreetMap in this map view…</p>
                  )}
                  {placesError && (
                    <div className="map-source-error" role="alert">
                      <span>{placesError}</span>
                      <button
                        type="button"
                        onClick={retryOpenStreetMapPlaces}
                      >
                        Retry
                      </button>
                    </div>
                  )}
                  {fixtureError && (
                    <div className="map-source-error" role="alert">
                      <span>{fixtureError}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setRestaurantRequestVersion((version) =>
                            version + 1
                          )}
                      >
                        Retry
                      </button>
                    </div>
                  )}
                  {hasCurrentPlacesResponse && !placesError &&
                    openStreetMapRestaurants.length === 0 && (
                    <p>No OpenStreetMap food places were found in this view.</p>
                  )}
                </div>

                <div className="restaurant-list">
                  {visibleRestaurants.length > 0
                    ? (
                      visibleRestaurants.map((restaurant) => {
                        const image = getRestaurantImage(restaurant);
                        return (
                        <motion.button
                          type="button"
                          key={restaurant.id}
                          className={`restaurant-card ${
                            selectedRestaurantId === restaurant.id
                              ? "active"
                              : ""
                          }`}
                          onClick={() => selectRestaurant(restaurant)}
                          whileTap={{ scale: 0.985 }}
                          aria-pressed={selectedRestaurantId === restaurant.id}
                        >
                          <div
                            className={`restaurant-card-visual food-type-${getRestaurantIcon(restaurant) ?? "default"}`}
                          >
                            {image
                              ? (
                                <img
                                  src={image.url}
                                  alt={image.altText}
                                />
                              )
                              : (
                                <FoodIllustration
                                  type={getRestaurantIcon(restaurant)}
                                  size={52}
                                />
                              )}

                            <span
                              className={`restaurant-visual-label ${
                                restaurant.source.kind === "openstreetmap"
                                  ? "is-osm"
                                  : ""
                              }`}
                              title={restaurant.source.kind === "openstreetmap"
                                ? "OpenStreetMap place"
                                : "Fictional demo listing"}
                            >
                              {restaurant.source.kind === "openstreetmap"
                                ? "OSM"
                                : restaurant.source.kind === "fixture"
                                ? "DEMO"
                                : "FOODCOMM"}
                            </span>
                          </div>

                          <div className="restaurant-card-info">
                            <div className="restaurant-card-title">
                              <h3>
                                {displayRestaurantName(restaurant.name)}
                              </h3>

                              {selectedRestaurantId === restaurant.id && (
                                <span className="selected-indicator">
                                  <Star size={13} />
                                </span>
                              )}
                            </div>

                            <p className="restaurant-category">
                              {formatRestaurantCategory(restaurant)}
                            </p>

                            <div className="restaurant-rating">
                              {restaurant.rating !== null &&
                                <Star size={13} fill="currentColor" />}
                              <strong>
                                {restaurant.rating?.toFixed(1) ?? "No rating"}
                              </strong>
                              <span>{formatReviewSummary(restaurant)}</span>
                            </div>

                            <div className="restaurant-card-meta">
                              <span>
                                <Wallet size={13} />
                                {formatRestaurantPrice(
                                  restaurant,
                                  filters.budget,
                                )}
                              </span>

                              <span>
                                <Navigation size={13} />
                                {formatDistance(restaurant.distanceKm)}
                              </span>
                            </div>

                            <div
                              className={`restaurant-status ${
                                restaurant.operatingStatus === "open"
                                  ? "is-open"
                                  : restaurant.operatingStatus === "closed"
                                  ? "is-closed"
                                  : ""
                              }`}
                            >
                              <Clock3 size={12} />
                              {formatRestaurantStatus(restaurant)}
                            </div>
                          </div>

                          <ArrowRight
                            className="restaurant-card-arrow"
                            size={17}
                          />
                        </motion.button>
                        );
                      })
                    )
                    : (
                      <div className="restaurant-empty-state">
                        <Search size={27} />
                        <h3>
                          {isLoadingRestaurantRecords || isLoadingPlaces
                            ? "Loading nearby places…"
                            : "No places match these criteria"}
                        </h3>
                        <p>
                          {isLoadingRestaurantRecords || isLoadingPlaces
                            ? "Results from FoodComm, OpenStreetMap, and demo listings will appear here."
                            : "Try changing your search or clearing one or more filters."}
                        </p>
                      </div>
                    )}
                </div>

                <div className="results-panel-footer">
                  OpenStreetMap data © contributors. Demo listings are
                  fictional; their ratings, prices, and hours are not verified.
                </div>
              </aside>

              {/* MAP CANVAS */}

              <div className="map-canvas">
                <MapContainer
                  center={mapCenter}
                  zoom={14}
                  scrollWheelZoom
                  className="foodcomm-map"
                >
                  <MapController center={mapCenter} />
                  <MapBoundsReporter onBoundsChange={onMapBoundsChange} />

                  <TileLayer
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />

                  {visibleMapRestaurants.map((restaurant) => {
                    const isRetained =
                      restaurant.source.kind === "openstreetmap" &&
                      !restaurant.source.sourceReferences.some((reference) =>
                        currentOsmReferenceKeys.has(
                          getOsmReferenceKey(reference),
                        )
                      );
                    return (
                      <Marker
                        key={restaurant.id}
                        position={getMapPosition(restaurant.coordinates)}
                        opacity={isRetained ? 0.55 : 1}
                        icon={createRestaurantIcon(
                          selectedRestaurantId === restaurant.id,
                          restaurant.source.kind === "openstreetmap",
                        )}
                        eventHandlers={{
                          click: () => selectRestaurant(restaurant),
                        }}
                      >
                        <Popup>
                          <strong>
                            {displayRestaurantName(restaurant.name)}
                          </strong>
                          {isRetained && <small> · Previously loaded</small>}
                          <br />
                          {formatRestaurantCategory(restaurant)}
                          <br />
                          {getRestaurantDescription(restaurant) &&
                            <small>
                              {getRestaurantDescription(restaurant)}
                            </small>}
                          {restaurant.source.kind === "openstreetmap" && (
                            <>
                              <br />
                              <small>OpenStreetMap contributor data</small>
                            </>
                          )}
                        </Popup>
                      </Marker>
                    );
                  })}
                </MapContainer>

                {/* EXPANDABLE RESTAURANT CARD */}

                <AnimatePresence>
                  {selectedRestaurant && (
                    <motion.aside
                      key={selectedRestaurant.id}
                      className={`restaurant-detail-sheet ${
                        detailExpanded ? "expanded" : "collapsed"
                      }`}
                      initial={{
                        opacity: 0,
                        y: shouldReduceMotion ? 0 : 12,
                      }}
                      animate={{
                        opacity: 1,
                        y: 0,
                        height: detailExpanded ? "min(560px, 78%)" : 82,
                      }}
                      exit={{
                        opacity: 0,
                        y: shouldReduceMotion ? 0 : 12,
                      }}
                      transition={{
                        opacity: {
                          duration: shouldReduceMotion ? 0 : 0.24,
                          ease: [0.22, 1, 0.36, 1],
                        },
                        y: {
                          duration: shouldReduceMotion ? 0 : 0.3,
                          ease: [0.22, 1, 0.36, 1],
                        },
                        height: {
                          duration: shouldReduceMotion
                            ? 0
                            : detailExpanded
                            ? 0.58
                            : 0.4,
                          ease: detailExpanded
                            ? [0.22, 1, 0.36, 1]
                            : [0.4, 0, 1, 1],
                        },
                      }}
                    >
                      {/* CARD SUMMARY */}

                      <div className="detail-sheet-header">
                        <div className="detail-sheet-summary">
                          <div
                            className={`detail-sheet-icon food-type-${getRestaurantIcon(selectedRestaurant) ?? "default"}`}
                          >
                            <FoodIllustration
                              type={getRestaurantIcon(selectedRestaurant)}
                              size={29}
                            />
                          </div>

                          <div className="detail-sheet-summary-copy">
                            <h3>
                              {displayRestaurantName(selectedRestaurant.name)}
                            </h3>
                            <span
                              className={`detail-sheet-source-badge source-${selectedRestaurant.source.kind}`}
                            >
                              {getRestaurantSourceLabel(selectedRestaurant)}
                            </span>

                            <div className="detail-sheet-meta">
                              <span className="detail-meta-rating">
                                {selectedRestaurant.rating !== null &&
                                  <Star size={12} fill="currentColor" />}
                                {selectedRestaurant.rating?.toFixed(1) ??
                                  "No rating"}
                              </span>

                              <span>
                                <Wallet size={12} />
                                {formatPrice(selectedRestaurant.priceInformation)}
                                {selectedRestaurant.priceInformation.status !==
                                    "unknown" &&
                                  ` · ${formatPriceStatus(selectedRestaurant.priceInformation)}`}
                              </span>

                              <span>
                                <Navigation size={12} />
                                {formatDistance(selectedRestaurant.distanceKm)}
                              </span>

                              <span
                                className={
                                  selectedRestaurant.operatingStatus === "open"
                                    ? "is-open"
                                    : selectedRestaurant.operatingStatus ===
                                        "closed"
                                    ? "is-closed"
                                    : ""
                                }
                              >
                                <Clock3 size={12} />
                                {formatRestaurantStatus(selectedRestaurant)}
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            className="detail-sheet-toggle"
                            aria-expanded={detailExpanded}
                            aria-label={detailExpanded
                              ? "Collapse restaurant details"
                              : "Expand restaurant details"}
                            onClick={() =>
                              setDetailExpanded((expanded) => !expanded)}
                          >
                            {detailExpanded
                              ? <ChevronDown size={21} />
                              : <ChevronUp size={21} />}
                          </button>
                        </div>
                      </div>

                      {/* EXPANDED CONTENT */}

                      <div
                        className="detail-sheet-content"
                        aria-hidden={!detailExpanded}
                      >
                        {selectedRestaurantImageUrl && (
                          <>
                            <img
                              className="detail-sheet-photo"
                              src={selectedRestaurantImageUrl}
                              alt={selectedRestaurantImage?.altText ||
                                displayRestaurantName(selectedRestaurant.name)}
                            />
                            {selectedRestaurantImage?.attribution && (
                              <small className="detail-photo-attribution">
                                Photo: {selectedRestaurantImage.attribution}
                              </small>
                            )}
                          </>
                        )}

                        <div className="detail-sheet-title">
                          <div>
                            <span className="results-eyebrow">
                              {getRestaurantSourceLabel(selectedRestaurant)}
                            </span>
                            {selectedRestaurantIsRetained && (
                              <span className="detail-sheet-source-badge">
                                Previously loaded map result
                              </span>
                            )}

                            <h2>
                              {displayRestaurantName(selectedRestaurant.name)}
                            </h2>
                            <p>{formatRestaurantCategory(selectedRestaurant)}</p>
                          </div>

                          <button
                            type="button"
                            className="detail-sheet-close"
                            aria-label="Close restaurant details"
                            onClick={() => {
                              setSelectedRestaurantId(null);
                              setDetailExpanded(false);
                            }}
                          >
                            <X size={17} />
                          </button>
                        </div>

                        <div className="detail-sheet-rating">
                          {selectedRestaurant.rating !== null
                            ? (
                              <>
                                <Star size={15} fill="currentColor" />
                                <strong>
                                  {selectedRestaurant.rating.toFixed(1)}
                                </strong>
                              </>
                            )
                            : <strong>No FoodComm rating</strong>}

                          <span>{formatReviewSummary(selectedRestaurant)}</span>

                          <span
                            className={
                              selectedRestaurant.operatingStatus === "open"
                                ? "is-open"
                                : selectedRestaurant.operatingStatus === "closed"
                                ? "is-closed"
                                : ""
                            }
                          >
                            {formatRestaurantStatus(selectedRestaurant)}
                          </span>
                        </div>

                        <div className="detail-sheet-price">
                          <Wallet size={14} />
                          <span>
                            {formatRestaurantPrice(
                              selectedRestaurant,
                              filters.budget,
                            )}
                          </span>
                        </div>

                        <p className="detail-sheet-description">
                          {getRestaurantDescription(selectedRestaurant) ??
                            "No description is available for this place."}
                        </p>

                        {/* MENU */}

                        <section className="detail-sheet-section">
                          <div className="detail-sheet-section-heading">
                            <h3>Menu</h3>
                            <span>
                              {selectedRestaurant.source.kind === "fixture"
                                ? "Demo menu"
                                : selectedRestaurant.source.kind ===
                                    "openstreetmap"
                                ? "Not provided by OpenStreetMap"
                                : "Available menu"}
                            </span>
                          </div>

                          <div className="profile-menu-list">
                            {selectedRestaurant.source.kind ===
                                "openstreetmap"
                              ? (
                                <p>
                                  Menu items and prices are not provided by
                                  OpenStreetMap.
                                </p>
                              )
                              : menuError
                              ? <p>{menuError}</p>
                              : isLoadingMenus
                              ? <p>Loading menu...</p>
                              : selectedMenuItems.length > 0
                              ? groupMenuItems(selectedMenuItems).map(
                                ([category, items]) => (
                                  <div
                                    className="profile-menu-category"
                                    key={category}
                                  >
                                    <h4 className="profile-menu-category-title">
                                      {category}
                                    </h4>
                                    {items.map((item) => (
                                      <div
                                        className={`profile-menu-item ${item.isAvailable ? "" : "is-unavailable"}`}
                                        key={item.id}
                                      >
                                        <div>
                                          <h4>{item.name}</h4>
                                          <p>{item.description}</p>
                                          {!item.isAvailable && (
                                            <small>Currently unavailable</small>
                                          )}
                                        </div>

                                        <div className="menu-item-price">
                                          <strong>
                                            {formatPrice(item.price)}
                                          </strong>
                                          {item.price.status !== "unknown" &&
                                            <small>
                                              {formatPriceStatus(item.price)}
                                            </small>}
                                        </div>
                                        {item.isPopular && (
                                          <span className="menu-popular-badge">
                                            Popular
                                          </span>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                ),
                              )
                              : <p>No menu available.</p>}
                          </div>
                        </section>

                        {/* LOCATION AND HOURS */}

                        <section className="detail-sheet-section">
                          <h3>Location & hours</h3>

                          <div className="profile-location">
                            <MapPin size={18} />

                            <div>
                              <strong>
                                {selectedRestaurant.address ??
                                  "Address unavailable"}
                              </strong>

                              <p>
                                {selectedRestaurant.coordinates.latitude.toFixed(4)},
                                {" "}
                                {selectedRestaurant.coordinates.longitude.toFixed(4)}
                              </p>
                            </div>
                          </div>

                          <div className="profile-hours">
                            <Clock3 size={17} />
                            <div>
                              <strong>
                                {formatRestaurantStatus(selectedRestaurant)}
                              </strong>
                              <p>
                                {selectedRestaurant.openingHours ??
                                  "Operating hours are unavailable."}
                              </p>
                            </div>
                          </div>

                          {(selectedRestaurant.contactInformation.email ||
                            selectedRestaurant.contactInformation.website ||
                            selectedRestaurant.contactInformation.phone) && (
                            <div className="profile-contact">
                              {selectedRestaurant.contactInformation.phone && (
                                <a
                                  href={`tel:${selectedRestaurant.contactInformation.phone}`}
                                >
                                  {selectedRestaurant.contactInformation.phone}
                                </a>
                              )}
                              {selectedRestaurant.contactInformation.email && (
                                <a
                                  href={`mailto:${selectedRestaurant.contactInformation.email}`}
                                >
                                  {selectedRestaurant.contactInformation.email}
                                </a>
                              )}
                              {selectedWebsiteUrl && (
                                <a
                                      href={selectedWebsiteUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  Visit website
                                </a>
                              )}
                            </div>
                          )}

                          {selectedRestaurant.dataProvenance &&
                            selectedRestaurant.dataProvenance.length > 0 && (
                            <div className="profile-provenance">
                              <strong>Information sources</strong>
                              {selectedRestaurant.dataProvenance.map(
                                (provenance) => {
                                  const sourceUrl = getSafeExternalUrl(
                                    provenance.sourceUrl,
                                  );
                                  return (
                                    <p key={provenance.id}>
                                      {provenance.fieldName.replace(/_/g, " ")}:{" "}
                                      {sourceUrl
                                        ? (
                                          <a
                                            href={sourceUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                          >
                                            {provenance.sourceName}
                                          </a>
                                        )
                                        : provenance.sourceName}
                                      {provenance.verifiedAt
                                        ? " · verified"
                                        : ""}
                                    </p>
                                  );
                                },
                              )}
                            </div>
                          )}
                        </section>

                        {selectedRestaurant.source.kind === "openstreetmap" &&
                          (
                            <p className="profile-osm-attribution">
                              <a
                                href={selectedOsmCopyrightUrl ??
                                  "https://www.openstreetmap.org/copyright"}
                                target="_blank"
                                rel="noreferrer"
                              >
                                {selectedRestaurant.source.attribution}
                              </a>
                              {" · "}
                              <a
                                href={selectedOsmUrl ??
                                  "https://www.openstreetmap.org/"}
                                target="_blank"
                                rel="noreferrer"
                              >
                                View {selectedRestaurant.source.osmType} #
                                {selectedRestaurant.source.osmId}
                              </a>
                              {" · "}
                              {selectedRestaurant.source.license}
                            </p>
                          )}

                        {/* SHOW ON MAP */}

                        <button
                          className="profile-directions"
                          onClick={() => {
                            setMapCenter(
                              getMapPosition(selectedRestaurant.coordinates),
                            );
                            setDetailExpanded(false);
                          }}
                        >
                          <Navigation size={17} />
                          Show on map
                          <ArrowRight size={17} />
                        </button>

                        <p className="profile-disclaimer">
                          {selectedRestaurant.source.kind === "fixture"
                            ? "Fictional demo listing. Restaurant details, menu, prices, ratings, and hours are illustrative."
                            : selectedRestaurant.source.kind ===
                                "openstreetmap"
                            ? "Place details are sourced from OpenStreetMap. Ratings, menus, and prices are not provided by this source."
                            : "Restaurant information may change; verify details directly with the restaurant."}
                        </p>
                      </div>
                    </motion.aside>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* LOCATION MESSAGE */}

            {locationMessage && (
              <div className="location-message" role="status">
                {locationMessage}
              </div>
            )}

            {/* DATA SOURCE NOTICE */}

            <div className="map-source-notice">
              OpenStreetMap places are community data. DEMO listings are
              fictional.
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </main>
  );
}

export default App;
