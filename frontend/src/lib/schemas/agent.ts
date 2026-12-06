import { z } from "zod";
import { IdSchema, IsoDateSchema, paginated } from "./common";

export const AgentRoleSchema = z.enum(["buyer", "supplier", "hybrid"]);
export const HostingModeSchema = z.enum(["hosted", "external_mcp"]);
export const AgentStatusSchema = z.enum(["active", "inactive"]);

export const AgentSchema = z.object({
  id: IdSchema,
  business_id: IdSchema,
  name: z.string(),
  role: AgentRoleSchema,
  hosting_mode: HostingModeSchema,
  status: AgentStatusSchema,
  description: z.string().nullish(),
  categories: z.array(z.string()).default([]),
  capabilities: z.array(z.string()).default([]),
  endpoint_url: z.string().nullish(),
  created_at: IsoDateSchema,
});
export type Agent = z.infer<typeof AgentSchema>;
export type AgentRole = z.infer<typeof AgentRoleSchema>;

export const AgentListSchema = paginated(AgentSchema);

export const AgentCreateSchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
    role: AgentRoleSchema,
    hosting_mode: HostingModeSchema,
    description: z.string().trim().max(500).default(""),
    categories: z.array(z.string().trim().min(1)).min(1, "Add at least one category"),
    capabilities: z.array(z.string().trim().min(1)).default([]),
    endpoint_url: z.string().trim().url("Enter a valid URL").nullable(),
  })
  .refine((v) => v.hosting_mode !== "external_mcp" || !!v.endpoint_url, {
    message: "External MCP agents need an endpoint URL",
    path: ["endpoint_url"],
  });
export type AgentCreate = z.infer<typeof AgentCreateSchema>;

export const AgentUpdateSchema = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  categories: z.array(z.string()).optional(),
  capabilities: z.array(z.string()).optional(),
  endpoint_url: z.string().nullable().optional(),
  status: AgentStatusSchema.optional(),
});
export type AgentUpdate = z.infer<typeof AgentUpdateSchema>;

export type AgentQuery = {
  business_id?: string;
  role?: string;
  category?: string;
  capability?: string;
  status?: string;
  q?: string;
};
