export const DEFAULT_APP_TIMEZONE = "Asia/Colombo";

function DateTimeFormat(
    timeZone: string,
    options: Intl.DateTimeFormatOptions
): Intl.DateTimeFormat {
    try {
        return new Intl.DateTimeFormat("en-CA", { ...options, timeZone });
    } catch {
        return new Intl.DateTimeFormat("en-CA", {
            ...options,
            timeZone: DEFAULT_APP_TIMEZONE,
        });
    }
}

/** Date key (YYYY-MM-DD) in the configured timezone, default Asia/Colombo. */
export function getColomboDateKey(
    date = new Date(),
    timeZone = DEFAULT_APP_TIMEZONE
): string {
    return DateTimeFormat(timeZone, {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(date);
}

export function getDateKeyInTimeZone(
    date = new Date(),
    timeZone = DEFAULT_APP_TIMEZONE
): string {
    return getColomboDateKey(date, timeZone);
}

function getTimeZoneOffsetMs(timeZone: string, date: Date): number {
    const parts = DateTimeFormat(timeZone, {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
    }).formatToParts(date);

    const read = (type: Intl.DateTimeFormatPartTypes) =>
        Number(parts.find((part) => part.type === type)?.value ?? 0);

    const asUtc = Date.UTC(
        read("year"),
        read("month") - 1,
        read("day"),
        read("hour") % 24,
        read("minute"),
        read("second")
    );
    return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** Converts a local date key + HH:mm in the configured timezone to a UTC Date. */
export function getZonedDateTime(
    dateKey: string,
    time = "08:00",
    timeZone = DEFAULT_APP_TIMEZONE
): Date {
    const [hours = "08", minutes = "00"] = time.split(":");
    const localGuess = new Date(
        `${dateKey}T${hours.padStart(2, "0")}:${minutes.padStart(2, "0")}:00Z`
    );
    const firstOffset = getTimeZoneOffsetMs(timeZone, localGuess);
    const utcMs = localGuess.getTime() - firstOffset;
    // Refine once to account for daylight-saving boundaries.
    const secondOffset = getTimeZoneOffsetMs(timeZone, new Date(utcMs));
    return new Date(localGuess.getTime() - secondOffset);
}
