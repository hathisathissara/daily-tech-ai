import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { Post } from "@/models/Post";

export async function GET() {
    try {
        await requireAdmin();
        await connectDB();

        const [
            publishedCount,
            failedCount,
            totalAttempted,
            categoryAgg,
            monthlyAgg,
        ] = await Promise.all([
            Post.countDocuments({ status: "Published" }),
            Post.countDocuments({ status: "Failed" }),
            Post.countDocuments({ status: { $in: ["Published", "Failed"] } }),
            Post.aggregate([
                { $group: { _id: "$category", count: { $sum: 1 } } },
                { $sort: { count: -1 } },
            ]),
            Post.aggregate([
                { $match: { status: "Published", publishedAt: { $ne: null } } },
                {
                    $group: {
                        _id: {
                            $dateToString: {
                                format: "%Y-%m",
                                date: "$publishedAt",
                                timezone: "Asia/Colombo",
                            },
                        },
                        count: { $sum: 1 },
                    },
                },
                { $sort: { _id: 1 } },
            ]),
        ]);

        const successRate =
            totalAttempted > 0
                ? Math.round((publishedCount / totalAttempted) * 100)
                : 0;

        return NextResponse.json({
            publishedCount,
            failedCount,
            successRate,
            categories: categoryAgg.map((c) => ({
                category: c._id || "Uncategorized",
                count: c.count,
            })),
            monthly: monthlyAgg.map((m) => ({
                month: m._id,
                count: m.count,
            })),
        });
    } catch (error) {
        if (error instanceof Error && error.message === "UNAUTHORIZED") {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        return NextResponse.json(
            { error: "Failed to load analytics." },
            { status: 500 }
        );
    }
}