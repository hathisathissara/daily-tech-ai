export const TOPIC_SELECTION_MODES = ["weekly", "random"] as const;
export type TopicSelectionMode = (typeof TOPIC_SELECTION_MODES)[number];

export const DAYS_OF_WEEK = [
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
    "sunday",
] as const;
export type DayOfWeek = (typeof DAYS_OF_WEEK)[number];

export type WeeklyTopicSchedule = Record<DayOfWeek, string>;

export const TECH_CATEGORIES = [
    "AI & Artificial Intelligence",
    "Technology News",
    "Cybersecurity",
    "Programming & Web Development",
    "Software & Developer Tools",
    "Gadgets & Smartphones",
    "Technology Tips",
    "Tech Facts",
    "Future Technology",
    "Weekly Technology Highlights",
] as const;

export const DEFAULT_WEEKLY_SCHEDULE: WeeklyTopicSchedule = {
    monday: "AI & Artificial Intelligence",
    tuesday: "Technology News",
    wednesday: "Cybersecurity",
    thursday: "Programming & Web Development",
    friday: "Software & Developer Tools",
    saturday: "Gadgets & Smartphones",
    sunday: "Technology Tips",
};

export const DAY_LABELS: Record<DayOfWeek, string> = {
    monday: "Monday",
    tuesday: "Tuesday",
    wednesday: "Wednesday",
    thursday: "Thursday",
    friday: "Friday",
    saturday: "Saturday",
    sunday: "Sunday",
};

export function getDayKeyInTimeZone(
    date = new Date(),
    timeZone = "Asia/Colombo"
): DayOfWeek {
    try {
        const weekday = new Intl.DateTimeFormat("en-US", {
            timeZone,
            weekday: "long",
        })
            .format(date)
            .toLowerCase();
        return (DAYS_OF_WEEK as readonly string[]).includes(weekday)
            ? (weekday as DayOfWeek)
            : "monday";
    } catch {
        return "monday";
    }
}

export function normalizeWeeklySchedule(
    value?: Partial<WeeklyTopicSchedule> | null
): WeeklyTopicSchedule {
    const schedule = { ...DEFAULT_WEEKLY_SCHEDULE };
    if (!value) return schedule;
    for (const day of DAYS_OF_WEEK) {
        const category = value[day];
        if (typeof category === "string" && category.trim()) {
            schedule[day] = category.trim();
        }
    }
    return schedule;
}
