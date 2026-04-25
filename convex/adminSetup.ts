import { mutation } from "./_generated/server";
import { v } from "convex/values";

// One-time setup mutation. Run this from the Convex dashboard after
// signing up through the app to promote your account to admin.
// Functions > adminSetup > setAdminByEmail > Run
export const setAdminByEmail = mutation({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .first();

    if (!user) {
      return { success: false, message: `No user found with email: ${email}` };
    }

    await ctx.db.patch(user._id, { role: "admin" });
    return { success: true, message: `${email} is now an admin.` };
  },
});
