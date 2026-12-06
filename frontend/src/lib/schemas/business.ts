import { z } from "zod";
import { IdSchema, IsoDateSchema, paginated } from "./common";

export const VerificationStatusSchema = z.enum(["unverified", "pending", "verified", "rejected"]);

export const BusinessSchema = z.object({
  id: IdSchema,
  name: z.string(),
  category: z.string(),
  description: z.string().nullish(),
  location: z.string(),
  contact_email: z.string().nullish(),
  capabilities: z.array(z.string()).default([]),
  verification_status: VerificationStatusSchema,
  created_at: IsoDateSchema,
});
export type Business = z.infer<typeof BusinessSchema>;

export const BusinessListSchema = paginated(BusinessSchema);

export const BusinessCreateSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
  category: z.string().trim().min(2, "Category is required"),
  description: z.string().trim().max(500).default(""),
  location: z.string().trim().min(2, "Location is required"),
  contact_email: z.string().trim().email("Enter a valid email"),
  capabilities: z.array(z.string().trim().min(1)).default([]),
});
export type BusinessCreate = z.infer<typeof BusinessCreateSchema>;

export const BusinessUpdateSchema = BusinessCreateSchema.partial();
export type BusinessUpdate = z.infer<typeof BusinessUpdateSchema>;

export type BusinessQuery = {
  q?: string;
  category?: string;
  location?: string;
  capability?: string;
  limit?: number;
  offset?: number;
};
