import type {
  OperatingHours,
  Restaurant,
  RestaurantIconName,
  RestaurantOperatingStatus,
  RestaurantPresentationInput,
  RestaurantStatus,
} from "../types";

const iconByCategorySlug: Record<string, RestaurantIconName> = {
  "japanese-ramen": "soup",
  "burgers-fast-food": "beef",
  "pizza-italian": "pizza",
  "coffee-cafe-desserts": "coffee",
};

const localWeekdayIndex: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function deriveRestaurantIcon(
  restaurant: Pick<RestaurantPresentationInput, "categories" | "cuisines">,
): RestaurantIconName | null {
  for (const category of restaurant.categories) {
    const categoryIcon = iconByCategorySlug[category.slug];
    if (categoryIcon) return categoryIcon;
  }

  const categoryText = restaurant.categories
    .flatMap((category) => [category.name, category.slug])
    .join(" ");
  const searchableText = normalizeText(
    [...restaurant.cuisines, categoryText].join(" "),
  );

  if (/\b(cafe|coffee|dessert)\b/.test(searchableText)) return "coffee";
  if (/\b(pizza|italian)\b/.test(searchableText)) return "pizza";
  if (/\b(burger|beef|american)\b/.test(searchableText)) return "beef";
  if (/\b(ramen|japanese|soup)\b/.test(searchableText)) return "soup";

  return null;
}

export function toRestaurantPresentation(
  restaurant: RestaurantPresentationInput,
): Restaurant {
  return {
    ...restaurant,
    icon: deriveRestaurantIcon(restaurant),
  };
}

export function getRestaurantImage(
  restaurant: Pick<Restaurant, "name" | "imageUrl" | "photos">,
): { url: string; altText: string; attribution: string | null } | null {
  const photo = restaurant.photos?.find((item) => item.isPrimary) ??
    restaurant.photos?.[0];
  const url = photo?.url ?? restaurant.imageUrl ?? null;
  if (!url) return null;

  return {
    url,
    altText: photo?.altText.trim() || restaurant.name?.trim() ||
      "Restaurant photo",
    attribution: photo?.url === url ? photo.attribution : null,
  };
}

export function getRestaurantDescription(
  restaurant: Pick<Restaurant, "description" | "shortDescription">,
): string | null {
  return restaurant.description?.trim() ||
    restaurant.shortDescription?.trim() ||
    null;
}

export function formatReviewSummary(
  restaurant: Pick<Restaurant, "reviewCount" | "source">,
): string {
  if (restaurant.reviewCount === null) return "Reviews unavailable";
  const label = restaurant.source.kind === "fixture"
    ? "sample reviews"
    : restaurant.reviewCount === 1
    ? "review"
    : "reviews";
  return `${restaurant.reviewCount} ${label}`;
}

function parseLocalTime(value: string): number | null {
  const match =
    /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.(\d{1,6}))?)?$/.exec(value);
  if (!match) return null;

  const [hours, minutes, seconds, milliseconds] = [
    Number(match[1]),
    Number(match[2]),
    Number(match[3] ?? 0),
    Number((match[4] ?? "").slice(0, 3).padEnd(3, "0")),
  ];

  return ((hours * 60 + minutes) * 60 + seconds) * 1000 + milliseconds;
}

function getLocalDateTime(
  now: Date,
  timezone: string,
): { weekday: number; time: number } | null {
  if (!Number.isFinite(now.getTime())) return null;

  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now);
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }

  const weekdayText = parts.find((part) => part.type === "weekday")?.value;
  const hour = Number(parts.find((part) => part.type === "hour")?.value);
  const minute = Number(parts.find((part) => part.type === "minute")?.value);
  const second = Number(parts.find((part) => part.type === "second")?.value);
  const weekday = weekdayText ? localWeekdayIndex[weekdayText] : undefined;

  if (
    weekday === undefined ||
    !Number.isInteger(hour) ||
    !Number.isInteger(minute) ||
    !Number.isInteger(second)
  ) {
    return null;
  }

  return {
    weekday,
    time: ((hour * 60 + minute) * 60 + second) * 1000 +
      now.getUTCMilliseconds(),
  };
}

function getScheduleTimes(
  hours: OperatingHours,
): { opensAt: number; closesAt: number } | null {
  if (hours.isClosed || !hours.opensAt || !hours.closesAt) return null;

  const opensAt = parseLocalTime(hours.opensAt);
  const closesAt = parseLocalTime(hours.closesAt);
  if (opensAt === null || closesAt === null) return null;

  return { opensAt, closesAt };
}

function formatScheduleTime(value: string): string | null {
  const time = parseLocalTime(value);
  if (time === null) return null;

  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.(\d+))?)?$/
    .exec(value);
  if (!match) return null;
  const seconds = Number(match[3] ?? 0);
  const fractionalSeconds = match[4];
  return seconds === 0 &&
      (!fractionalSeconds || /^0+$/.test(fractionalSeconds))
    ? `${match[1]}:${match[2]}`
    : value;
}

export function formatOperatingHours(
  operatingHours: readonly OperatingHours[],
  timezone: string | null,
): string | null {
  if (operatingHours.length === 0) return null;
  if (
    new Set(operatingHours.map((hours) => hours.dayOfWeek)).size !==
      operatingHours.length
  ) {
    return null;
  }

  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const schedule = [...operatingHours]
    .sort((first, second) => first.dayOfWeek - second.dayOfWeek)
    .map((hours) => {
      const dayName = dayNames[hours.dayOfWeek];
      if (hours.isClosed) return `${dayName}: closed`;
      if (!hours.opensAt || !hours.closesAt) return null;

      const opensAt = formatScheduleTime(hours.opensAt);
      const closesAt = formatScheduleTime(hours.closesAt);
      if (!opensAt || !closesAt) return null;
      const opensAtTime = parseLocalTime(hours.opensAt);
      const closesAtTime = parseLocalTime(hours.closesAt);
      if (opensAtTime === null || closesAtTime === null) return null;
      if (opensAtTime === closesAtTime) return `${dayName}: 24 hours`;
      if (closesAtTime < opensAtTime) {
        return `${dayName}: ${opensAt}-${closesAt} (next day)`;
      }
      return `${dayName}: ${opensAt}-${closesAt}`;
    });

  if (schedule.some((entry) => entry === null)) return null;
  const formattedSchedule = schedule.join("; ");
  return timezone?.trim()
    ? `${formattedSchedule} (${timezone})`
    : formattedSchedule;
}

export function calculateRestaurantOperatingStatus(
  restaurantStatus: RestaurantStatus,
  timezone: string | null,
  operatingHours: readonly OperatingHours[],
  now: Date = new Date(),
): RestaurantOperatingStatus {
  if (restaurantStatus === "unknown") return "unknown";
  if (restaurantStatus !== "active") return "closed";
  if (!timezone?.trim() || operatingHours.length === 0) return "unknown";

  const localDateTime = getLocalDateTime(now, timezone);
  if (!localDateTime) return "unknown";

  const scheduleByDay = new Map<number, OperatingHours>();
  for (const hours of operatingHours) {
    if (
      !Number.isInteger(hours.dayOfWeek) ||
      hours.dayOfWeek < 0 ||
      hours.dayOfWeek > 6 ||
      scheduleByDay.has(hours.dayOfWeek) ||
      (hours.isClosed && (hours.opensAt !== null || hours.closesAt !== null)) ||
      (!hours.isClosed && (!hours.opensAt || !hours.closesAt))
    ) {
      return "unknown";
    }

    scheduleByDay.set(hours.dayOfWeek, hours);
  }

  const previousDay = (localDateTime.weekday + 6) % 7;
  const previousHours = scheduleByDay.get(previousDay);
  if (previousHours && !previousHours.isClosed) {
    const previousTimes = getScheduleTimes(previousHours);
    if (!previousTimes) return "unknown";

    if (
      previousTimes.closesAt <= previousTimes.opensAt &&
      localDateTime.time < previousTimes.closesAt
    ) {
      return "open";
    }
  }

  const todaysHours = scheduleByDay.get(localDateTime.weekday);
  if (!todaysHours) return "unknown";
  if (todaysHours.isClosed) return "closed";

  const todayTimes = getScheduleTimes(todaysHours);
  if (!todayTimes) return "unknown";

  const isOpen = todayTimes.closesAt <= todayTimes.opensAt
    ? localDateTime.time >= todayTimes.opensAt ||
      localDateTime.time < todayTimes.closesAt
    : localDateTime.time >= todayTimes.opensAt &&
      localDateTime.time < todayTimes.closesAt;

  return isOpen ? "open" : "closed";
}
