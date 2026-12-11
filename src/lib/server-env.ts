import "server-only";

import { z } from "zod";

/** Server-only secrets. Optional so the app runs without AI; features degrade gracefully. */
const serverEnvSchema = z.object({
  GEMINI_API_KEY: z.string().min(10).optional(),
});

export const serverEnv = serverEnvSchema.parse({
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || undefined,
});
