export interface BoundingBoxCacheKeyInput {
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface SuccessCacheResult<T> {
  value: T;
  cacheHit: boolean;
  deduplicated: boolean;
}

export interface AsyncSuccessCache<T> {
  getOrLoad(
    key: string,
    load: () => Promise<T> | T,
  ): Promise<SuccessCacheResult<T>>;
}

export function getBoundingBoxCacheKey(
  bounds: BoundingBoxCacheKeyInput,
): string {
  const normalize = (coordinate: number) =>
    Object.is(coordinate, -0) ? "0" : String(coordinate);

  return [
    bounds.south,
    bounds.west,
    bounds.north,
    bounds.east,
  ].map(normalize).join(",");
}

export function createAsyncSuccessCache<T>({
  ttlMs,
  maxEntries,
  now = () => performance.now(),
}: {
  ttlMs: number;
  maxEntries: number;
  now?: () => number;
}): AsyncSuccessCache<T> {
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) {
    throw new RangeError("Cache TTL must be finite and positive.");
  }
  if (!Number.isSafeInteger(maxEntries) || maxEntries < 1) {
    throw new RangeError("Cache capacity must be a positive integer.");
  }

  const cachedValues = new Map<string, { value: T; expiresAt: number }>();
  const inFlight = new Map<string, Promise<T>>();

  function getFreshValue(key: string): { value: T } | null {
    const entry = cachedValues.get(key);
    if (!entry || entry.expiresAt <= now()) return null;

    cachedValues.delete(key);
    cachedValues.set(key, entry);
    return { value: entry.value };
  }

  function store(key: string, value: T): void {
    cachedValues.delete(key);
    cachedValues.set(key, { value, expiresAt: now() + ttlMs });

    while (cachedValues.size > maxEntries) {
      const oldestKey = cachedValues.keys().next().value;
      if (oldestKey === undefined) break;
      cachedValues.delete(oldestKey);
    }
  }

  return {
    async getOrLoad(key, load) {
      const cachedValue = getFreshValue(key);
      if (cachedValue !== null) {
        return {
          value: cachedValue.value,
          cacheHit: true,
          deduplicated: false,
        };
      }

      const existingRequest = inFlight.get(key);
      if (existingRequest) {
        return {
          value: await existingRequest,
          cacheHit: false,
          deduplicated: true,
        };
      }

      const request = Promise.resolve().then(load);
      inFlight.set(key, request);
      try {
        const value = await request;
        store(key, value);
        return { value, cacheHit: false, deduplicated: false };
      } finally {
        if (inFlight.get(key) === request) inFlight.delete(key);
      }
    },
  };
}
