import { connectDB } from "./mongodb";
import { AISettings } from "@/models/AISettings";
import { Topic } from "@/models/Topic";
import { Post } from "@/models/Post";
import { Automation, DEFAULT_TECH_CATEGORIES } from "@/models/Automation";
import {
    DEFAULT_APP_TIMEZONE,
    getColomboDateKey,
} from "./colombo-time";
import {
    getDayKeyInTimeZone,
    normalizeWeeklySchedule,
    type DayOfWeek,
    type TopicSelectionMode,
} from "./topic-constants";

export interface TopicSelection {
    category: string;
    customTopic?: string;
    selectedTopicId?: string;
    mode: TopicSelectionMode;
    day?: DayOfWeek;
    dateKey: string;
}

async function getTopicSettings() {
    await connectDB();
    let settings = await AISettings.findOne().lean();
    if (!settings) {
        await AISettings.create({});
        settings = await AISettings.findOne().lean();
    }
    const enabled = settings?.enabledCategories;
    const activeCategories =
        Array.isArray(enabled) && enabled.length > 0
            ? enabled
            : DEFAULT_TECH_CATEGORIES;
    return {
        mode: (settings?.topicMode === "random" ? "random" : "weekly") as TopicSelectionMode,
        weeklySchedule: normalizeWeeklySchedule(settings?.weeklySchedule),
        activeCategories: [...activeCategories] as string[],
    };
}

async function getConfiguredTimeZone(explicitTimeZone?: string): Promise<string> {
    if (explicitTimeZone) return explicitTimeZone;
    const automation = await Automation.findOne().select("timezone").lean();
    return automation?.timezone || DEFAULT_APP_TIMEZONE;
}

function randomFrom<T>(items: T[]): T {
    return items[Math.floor(Math.random() * items.length)];
}

/**
 * Resolves the category/topic used for a generation run.
 * - weekly (default): the category assigned to the current configured-timezone day.
 * - random: a topic from the active pool, recycling used topics only when no
 *   available topics remain, while avoiding the most recently used ones.
 */
export async function resolveTopicForGeneration(options?: {
    category?: string;
    customTopic?: string;
    timeZone?: string;
    date?: Date;
}): Promise<TopicSelection> {
    const [settings, timeZone] = await Promise.all([
        getTopicSettings(),
        getConfiguredTimeZone(options?.timeZone),
    ]);
    const date = options?.date || new Date();
    const dateKey = getColomboDateKey(date, timeZone);

    if (options?.customTopic || options?.category) {
        return {
            category:
                options.category ||
                settings.activeCategories[0] ||
                DEFAULT_TECH_CATEGORIES[0],
            customTopic: options.customTopic,
            mode: settings.mode,
            dateKey,
        };
    }

    if (settings.mode === "random") {
        const available = await Topic.find({
            status: "available",
            category: { $in: settings.activeCategories },
        })
            .select("_id title category")
            .lean();

        if (available.length > 0) {
            const picked = randomFrom(available);
            return {
                category: picked.category,
                customTopic: picked.title,
                selectedTopicId: picked._id.toString(),
                mode: "random",
                dateKey,
            };
        }

        // Every topic in the active pool has been used. Recycle the pool and
        // select from the oldest-used half so recently covered topics stay out
        // of immediate rotation.
        const used = await Topic.find({
            status: "used",
            category: { $in: settings.activeCategories },
        })
            .sort({ usedAt: 1, updatedAt: 1 })
            .select("_id title category")
            .lean();

        if (used.length > 0) {
            const ids = used.map((topic) => topic._id);
            await Topic.updateMany(
                { _id: { $in: ids } },
                { $set: { status: "available", usedAt: null } }
            );
            const oldestPool = used.slice(0, Math.max(1, Math.ceil(used.length / 2)));
            const picked = randomFrom(oldestPool);
            return {
                category: picked.category,
                customTopic: picked.title,
                selectedTopicId: picked._id.toString(),
                mode: "random",
                dateKey,
            };
        }

        // No queued topics at all: pick an active category (avoiding the most
        // recent post's category when alternatives exist) and let the AI
        // research a genuinely fresh topic.
        let categoryPool = settings.activeCategories;
        if (categoryPool.length > 1) {
            const lastPost = await Post.findOne()
                .sort({ createdAt: -1 })
                .select("category")
                .lean();
            if (lastPost?.category) {
                const filtered = categoryPool.filter((c) => c !== lastPost.category);
                if (filtered.length > 0) {
                    categoryPool = filtered;
                }
            }
        }
        return {
            category: randomFrom(categoryPool),
            mode: "random",
            dateKey,
        };
    }

    const day = getDayKeyInTimeZone(date, timeZone);
    const assigned = settings.weeklySchedule[day];
    const category = settings.activeCategories.includes(assigned)
        ? assigned
        : settings.activeCategories[0] || DEFAULT_TECH_CATEGORIES[0];

    return {
        category,
        mode: "weekly",
        day,
        dateKey,
    };
}

