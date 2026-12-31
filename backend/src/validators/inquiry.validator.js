import { z } from "zod";

export const inquirySchema = z.object({
  name: z
    .string({ required_error: "Please enter your name." })
    .trim()
    .min(2, "Please enter your name (at least 2 characters).")
    .max(100, "Name must be 100 characters or fewer."),
  email: z
    .string({ required_error: "Please enter your email address." })
    .trim()
    .email("Please enter a valid email address, such as you@company.com.")
    .max(255, "Email address is too long."),
  service: z
    .string({ required_error: "Please choose the service you need." })
    .trim()
    .min(2, "Please choose the service you need.")
    .max(100, "Service selection is too long."),
  description: z
    .string({ required_error: "Please share a little about your project." })
    .trim()
    .min(20, "Please share at least 20 characters so we have enough context.")
    .max(4000, "Project description must be 4000 characters or fewer."),
  timeline: z
    .string()
    .trim()
    .max(50, "Timeline must be 50 characters or fewer.")
    .optional()
    .nullable()
    .transform((val) => (val ? val : null)),
});

/**
 * Validates an incoming inquiry payload and returns normalized data or per-field errors.
 */
export function validateInquiryPayload(body) {
  const parsed = inquirySchema.safeParse(body ?? {});
  if (parsed.success) {
    return { ok: true, data: parsed.data, errors: {} };
  }

  const errors = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0];
    if (typeof field === "string" && !errors[field]) {
      errors[field] = issue.message;
    }
  }

  return { ok: false, data: null, errors };
}
