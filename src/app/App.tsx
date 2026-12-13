import {
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
  useEffect,
  useState,
} from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { PanInfo } from "framer-motion";
import {
  ArrowRight,
  Beef,
  ChevronDown,
  ChevronUp,
  Clock3,
  Coffee,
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
  restaurantRepository,
} from "../features/restaurants/services/restaurantRepository";
import type {
  Coordinates,
  Menu,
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
  return restaurant.categories.map((category) => category.name).join(" ");
}

function formatOperatingStatus(status: Restaurant["operatingStatus"]): string {
  if (status === "unknown") return "Hours unavailable";

  return status === "open" ? "Open" : "Closed";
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

const createRestaurantIcon = (selected: boolean) =>
  L.divIcon({
    className: "restaurant-marker-wrapper",
    html: `
      <div class="restaurant-marker ${selected ? "selected" : ""}">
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
    map.flyTo(center, 15, { duration: 1.2 });
  }, [center, map]);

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

  const [detailExpanded, setDetailExpanded] = useState(false);

  const [mapCenter, setMapCenter] = useState<[number, number]>(
    DEFAULT_MAP_CENTER,
  );
  const [searchCenter, setSearchCenter] = useState<Coordinates>({
    latitude: DEFAULT_MAP_CENTER[0],
    longitude: DEFAULT_MAP_CENTER[1],
  });
  const [restaurantRequestVersion, setRestaurantRequestVersion] = useState(0);
  const [restaurantResponse, setRestaurantResponse] = useState<{
    requestKey: string;
    results: RestaurantSearchResult[];
    error: string | null;
  } | null>(null);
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

  const restaurantRequestKey = JSON.stringify([
    mapQuery,
    searchCenter.latitude,
    searchCenter.longitude,
    restaurantRequestVersion,
  ]);

  useEffect(() => {
    let isCurrentRequest = true;
    const filters = {
      center: searchCenter,
      sort: { by: "distance", direction: "asc" } as const,
    };

    const request = mapQuery.trim()
      ? restaurantRepository.searchRestaurants(mapQuery, filters)
      : restaurantRepository.getRestaurants(filters);

    void request
      .then((results) => {
        if (isCurrentRequest) {
          setRestaurantResponse({
            requestKey: restaurantRequestKey,
            results,
            error: null,
          });
        }
      })
      .catch((error: unknown) => {
        if (!isCurrentRequest) return;

        console.error("Failed to load restaurant data.", error);

        setRestaurantResponse({
          requestKey: restaurantRequestKey,
          results: [],
          error: "Restaurant data could not be loaded. Please try again.",
        });
      });

    return () => {
      isCurrentRequest = false;
    };
  }, [mapQuery, restaurantRequestKey, searchCenter]);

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
    restaurantResponse?.requestKey === restaurantRequestKey;
  const visibleRestaurants = hasCurrentRestaurantResponse
    ? restaurantResponse.results
    : [];
  const restaurantError = hasCurrentRestaurantResponse
    ? restaurantResponse.error
    : null;
  const isLoadingRestaurants = !hasCurrentRestaurantResponse;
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
    setDetailExpanded(false);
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
  ) ?? null;
  const selectedMenuItems = selectedRestaurantMenus.flatMap(
    (menu) => menu.items,
  );

  const selectRestaurant = (restaurant: RestaurantSearchResult) => {
    setSelectedRestaurantId(restaurant.id);
    setDetailExpanded(false);
    setMapCenter(getMapPosition(restaurant.coordinates));
  };

  /* =========================================
     EXPANDABLE CARD DRAG
  ========================================= */

  const handleSheetDragEnd = (
    _: globalThis.MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo,
  ) => {
    if (info.offset.y < -45) {
      setDetailExpanded(true);
    } else if (info.offset.y > 45) {
      setDetailExpanded(false);
    }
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

              <div className="map-search-summary">
                <Search size={17} />
                <span>{mapQuery || "Explore nearby food"}</span>
              </div>

              <button
                className="map-location-button"
                onClick={findMyLocation}
                aria-label="Find my location"
              >
                <LocateFixed size={19} />
              </button>
            </div>

            <div className="map-results-count">
              {visibleRestaurants.length} sample{" "}
              {visibleRestaurants.length === 1 ? "place" : "places"}
              {mapQuery ? ` for "${mapQuery}"` : " to explore"}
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

                <div className="restaurant-list">
                  {restaurantError
                    ? (
                      <div className="restaurant-empty-state">
                        <Search size={27} />
                        <h3>Restaurant data unavailable</h3>
                        <p>{restaurantError}</p>
                        <button
                          className="explore-button"
                          onClick={() =>
                            setRestaurantRequestVersion((version) => version + 1)}
                        >
                          Try again <ArrowRight size={17} />
                        </button>
                      </div>
                    )
                    : isLoadingRestaurants
                    ? (
                      <div className="restaurant-empty-state">
                        <h3>Loading sample places...</h3>
                      </div>
                    )
                    : visibleRestaurants.length > 0
                    ? (
                      visibleRestaurants.map((restaurant) => (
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
                            className={`restaurant-card-visual food-type-${restaurant.icon ?? "default"}`}
                          >
                            <FoodIllustration
                              type={restaurant.icon}
                              size={52}
                            />

                            <span className="restaurant-visual-label">
                              SAMPLE
                            </span>
                          </div>

                          <div className="restaurant-card-info">
                            <div className="restaurant-card-title">
                              <h3>{restaurant.name}</h3>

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
                              <Star size={13} fill="currentColor" />
                              <strong>
                                {restaurant.rating?.toFixed(1) ?? "N/A"}
                              </strong>
                              <span>
                                ({restaurant.reviewCount} reviews)
                              </span>
                            </div>

                            <div className="restaurant-card-meta">
                              <span>
                                <Wallet size={13} />
                                {formatPrice(restaurant.priceInformation)}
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
                              {formatOperatingStatus(
                                restaurant.operatingStatus,
                              )}
                            </div>
                          </div>

                          <ArrowRight
                            className="restaurant-card-arrow"
                            size={17}
                          />
                        </motion.button>
                      ))
                    )
                    : (
                      <div className="restaurant-empty-state">
                        <Search size={27} />
                        <h3>No places found</h3>
                        <p>
                          We couldn't find a sample listing for "{mapQuery}".
                          Try another food or cuisine.
                        </p>
                      </div>
                    )}
                </div>

                <div className="results-panel-footer">
                  Sample ratings, prices, distances, and opening statuses. Not
                  verified restaurant information.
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

                  <TileLayer
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />

                  {visibleRestaurants.map((restaurant) => (
                    <Marker
                      key={restaurant.id}
                      position={getMapPosition(restaurant.coordinates)}
                      icon={createRestaurantIcon(
                        selectedRestaurantId === restaurant.id,
                      )}
                      eventHandlers={{
                        click: () => selectRestaurant(restaurant),
                      }}
                    >
                      <Popup>
                        <strong>{restaurant.name}</strong>
                        <br />
                        {formatRestaurantCategory(restaurant)}
                        <br />
                        <small>{restaurant.description}</small>
                      </Popup>
                    </Marker>
                  ))}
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
                        y: 35,
                      }}
                      animate={{
                        opacity: 1,
                        y: 0,
                        height: detailExpanded ? "min(560px, 78%)" : 82,
                      }}
                      exit={{
                        opacity: 0,
                        y: 35,
                      }}
                      transition={{
                        duration: 0.4,
                        ease: [1, 1, 1, 1],
                      }}
                    >
                      {/* CARD HANDLE AND SUMMARY */}

                      <motion.div
                        className="detail-sheet-handle-area"
                        drag="y"
                        dragConstraints={{
                          top: 0,
                          bottom: 0,
                        }}
                        dragElastic={0.15}
                        onDragEnd={handleSheetDragEnd}
                        onClick={() => setDetailExpanded(!detailExpanded)}
                      >
                        <div className="detail-sheet-handle" />

                        <div className="detail-sheet-summary">
                          <div
                            className={`detail-sheet-icon food-type-${selectedRestaurant.icon}`}
                          >
                            <FoodIllustration
                              type={selectedRestaurant.icon}
                              size={29}
                            />
                          </div>

                          <div className="detail-sheet-summary-copy">
                            <h3>{selectedRestaurant.name}</h3>

                            <div className="detail-sheet-meta">
                              <span>
                                <Star size={12} fill="currentColor" />
                                {selectedRestaurant.rating?.toFixed(1) ?? "N/A"}
                              </span>

                              <span>
                                {formatPrice(
                                  selectedRestaurant.priceInformation,
                                )}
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
                                {formatOperatingStatus(
                                  selectedRestaurant.operatingStatus,
                                )}
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            className="detail-sheet-toggle"
                            aria-label={detailExpanded
                              ? "Collapse restaurant details"
                              : "Expand restaurant details"}
                            onClick={(event) => {
                              event.stopPropagation();
                              setDetailExpanded(!detailExpanded);
                            }}
                          >
                            {detailExpanded
                              ? <ChevronDown size={21} />
                              : <ChevronUp size={21} />}
                          </button>
                        </div>
                      </motion.div>

                      {/* EXPANDED CONTENT */}

                      <div className="detail-sheet-content">
                        <div className="detail-sheet-title">
                          <div>
                            <span className="results-eyebrow">
                              RESTAURANT DETAILS
                            </span>

                            <h2>{selectedRestaurant.name}</h2>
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
                          <Star size={15} fill="currentColor" />

                          <strong>
                            {selectedRestaurant.rating?.toFixed(1) ?? "N/A"}
                          </strong>

                          <span>
                            ({selectedRestaurant.reviewCount} sample reviews)
                          </span>

                          <span
                            className={
                              selectedRestaurant.operatingStatus === "open"
                                ? "is-open"
                                : selectedRestaurant.operatingStatus === "closed"
                                ? "is-closed"
                                : ""
                            }
                          >
                            {formatOperatingStatus(
                              selectedRestaurant.operatingStatus,
                            )}
                          </span>
                        </div>

                        <p className="detail-sheet-description">
                          {selectedRestaurant.description}{" "}
                          This is demonstration content for the FoodComm
                          prototype.
                        </p>

                        {/* MENU */}

                        <section className="detail-sheet-section">
                          <div className="detail-sheet-section-heading">
                            <h3>Menu</h3>
                            <span>Sample prices</span>
                          </div>

                          <div className="profile-menu-list">
                            {menuError
                              ? <p>{menuError}</p>
                              : isLoadingMenus
                              ? <p>Loading menu...</p>
                              : selectedMenuItems.length > 0
                              ? selectedMenuItems.map((item) => (
                                <div
                                  className="profile-menu-item"
                                  key={item.id}
                                >
                                  <div>
                                    <h4>{item.name}</h4>
                                    <p>{item.description}</p>
                                  </div>

                                  <strong>{formatPrice(item.price)}</strong>
                                </div>
                              ))
                              : <p>No menu available.</p>}
                          </div>
                        </section>

                        {/* LOCATION */}

                        <section className="detail-sheet-section">
                          <h3>Location</h3>

                          <div className="profile-location">
                            <MapPin size={18} />

                            <div>
                              <strong>Sample map location</strong>

                              <p>
                                {selectedRestaurant.coordinates.latitude.toFixed(4)},
                                {" "}
                                {selectedRestaurant.coordinates.longitude.toFixed(4)}
                              </p>
                            </div>
                          </div>
                        </section>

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
                          This restaurant, its menu, prices, ratings, and
                          opening status are fictional sample data.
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

            {/* DEMO NOTICE */}

            <div className="map-demo-notice">
              Sample locations only. Not verified restaurants.
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </main>
  );
}

export default App;
