import { query } from "./_generated/server";
import { getAuthUserId } from "@convex-dev/auth/server";

export const isAdmin = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return false;
    const user = await ctx.db.get(userId);
    return user?.role === "admin";
  },
});

export const getStats = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    const user = await ctx.db.get(userId);
    if (user?.role !== "admin") return null;

    const users = await ctx.db.query("users").take(500);

    const userStats = await Promise.all(
      users.map(async (u) => {
        const tasks = await ctx.db
          .query("tasks")
          .withIndex("by_user", (q) => q.eq("userId", u._id))
          .take(1000);
        return {
          id: u._id,
          email: u.email,
          role: u.role ?? null,
          taskCount: tasks.length,
          completedCount: tasks.filter((t) => t.is_complete).length,
          createdAt: u._creationTime,
        };
      })
    );

    const totalTasks = userStats.reduce((sum, u) => sum + u.taskCount, 0);
    const totalCompleted = userStats.reduce((sum, u) => sum + u.completedCount, 0);

    return {
      totalUsers: users.length,
      totalTasks,
      totalCompleted,
      users: userStats,
    };
  },
});
