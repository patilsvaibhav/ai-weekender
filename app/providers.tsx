"use client";

/**
 * providers.tsx
 *
 * Wraps the app with ConvexAuthNextjsProvider (from @convex-dev/auth/nextjs).
 *
 * ConvexAuthNextjsProvider is the Next.js-optimised version of ConvexAuthProvider.
 * It internally uses ConvexProviderWithAuth so you do NOT separately render
 * ConvexProvider — this single component handles both concerns.
 *
 * The NEXT_PUBLIC_CONVEX_URL env var must be set (e.g. in .env.local) after
 * running `npx convex dev` for the first time.
 */
import { ConvexAuthProvider } from "@convex-dev/auth/react";
import { ConvexReactClient } from "convex/react";
import { ReactNode } from "react";

const convex = new ConvexReactClient(
  process.env.NEXT_PUBLIC_CONVEX_URL as string
);

export default function Providers({ children }: { children: ReactNode }) {
  return (
    <ConvexAuthProvider client={convex}>
      {children}
    </ConvexAuthProvider>
  );
}
