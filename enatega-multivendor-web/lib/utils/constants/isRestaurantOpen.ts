type TimeValue = string[] | string | null | undefined;

export interface OpeningSlot {
  startTime?: TimeValue;
  endTime?: TimeValue;
}

export interface OpeningTime {
  day?: string | null;
  times?: OpeningSlot[] | null;
}

export interface Restaurant {
  _id: string;
  name: string;
  image: string;
  address: string;
  reviewAverage: number;
  reviewCount: number;
  shopType: string;
  slug: string;
  isAvailable?: boolean | null;
  isActive?: boolean | null;
  openingOverride?: boolean | null;
  openingOverrideUntil?: string | null;
  location: {
    coordinates: [number, number];
  };
  openingTimes?: OpeningTime[] | null;
}

type OpenStateInput =
  | Restaurant
  | {
      isAvailable?: boolean | null;
      isActive?: boolean | null;
      openingOverride?: boolean | null;
      openingOverrideUntil?: string | null;
      openingTimes?: OpeningTime[] | null;
    }
  | OpeningTime[]
  | null
  | undefined;

const toMinutes = (time: TimeValue): number | null => {
  if (Array.isArray(time)) {
    if (time.length !== 2 || !time.every((part) => /^\d{1,2}$/.test(part))) return null;

    const hours = Number(time[0]);
    const minutes = Number(time[1]);

    if (!Number.isInteger(hours) || !Number.isInteger(minutes) ||
        hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;

    return hours * 60 + minutes;
  }

  if (typeof time === "string") {
    if (!/^\d{1,2}:\d{1,2}$/.test(time)) return null;
    const [hours, minutes] = time.split(":");
    if (hours == null || minutes == null) return null;

    const parsedHours = Number(hours);
    const parsedMinutes = Number(minutes);

    if (!Number.isInteger(parsedHours) || !Number.isInteger(parsedMinutes) ||
        parsedHours < 0 || parsedHours > 23 || parsedMinutes < 0 || parsedMinutes > 59) {
      return null;
    }

    return parsedHours * 60 + parsedMinutes;
  }

  return null;
};

const getOpeningTimes = (input: OpenStateInput): OpeningTime[] => {
  if (Array.isArray(input)) return input;
  return input?.openingTimes ?? [];
};

export const normalizeOpeningDay = (day?: string | null) =>
  day?.trim().slice(0, 3).toUpperCase() ?? "";

export function isRestaurantOpen(input: OpenStateInput): boolean {
  if (!input) return false;

  if (!Array.isArray(input)) {
    if (input.isAvailable === false || input.isActive === false) {
      return false;
    }
    if (typeof input.openingOverride === "boolean") {
      if (!input.openingOverrideUntil) return input.openingOverride;
      const expiry = Date.parse(input.openingOverrideUntil);
      if (Number.isFinite(expiry) && Date.now() < expiry) return input.openingOverride;
    }
  }

  const openingTimes = getOpeningTimes(input);
  if (!openingTimes.length) return false;

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Costa_Rica",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const currentDay = parts.find((part) => part.type === "weekday")?.value.toUpperCase();
  const hour = Number(parts.find((part) => part.type === "hour")?.value);
  const minute = Number(parts.find((part) => part.type === "minute")?.value);
  const nowTotal = hour * 60 + minute;
  const days = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
  const dayIndex = days.findIndex((day) => day === currentDay);
  if (dayIndex < 0 || !Number.isFinite(nowTotal)) return false;
  const previousDay = days[(dayIndex + 6) % 7];

  return openingTimes.some(({ day, times }) =>
    times?.some(({ startTime, endTime }) => {
      const start = toMinutes(startTime);
      const end = toMinutes(endTime);
      if (start === null || end === null || start === end) return false;

      const normalizedDay = normalizeOpeningDay(day);
      if (start < end) {
        return normalizedDay === currentDay && nowTotal >= start && nowTotal < end;
      }
      return (normalizedDay === currentDay && nowTotal >= start) ||
        (normalizedDay === previousDay && nowTotal < end);
    }),
  );
}
