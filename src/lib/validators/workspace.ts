import { z } from "zod";

export const createWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Workspace name must be at least 2 characters")
    .max(80, "Workspace name must be 80 characters or fewer"),
});

export const invitePartnerSchema = z.object({
  workspaceId: z.string().uuid("Invalid workspace ID"),
  email: z.string().trim().email("Enter a valid email address"),
});

export const acceptInviteSchema = z.object({
  token: z.string().trim().min(16, "Invalid invitation token"),
});

export const upiEntrySchema = z.object({
  id: z.string().min(1),
  label: z.string().trim().min(1, "Label is required").max(40),
  upi_id: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9.\-_]{2,}@[a-zA-Z0-9.\-_]{2,}$/, "Enter a valid UPI ID (e.g. name@ybl)"),
  is_default: z.boolean(),
  account_id: z.string().uuid().nullable().optional(),
  account_label: z.string().trim().max(60).optional(),
});

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2, "Name is too short").max(80),
  displayName: z.string().trim().min(2, "Display name is too short").max(40),
  upiId: z.string().trim().max(80).default(""),
  upiIds: z.array(upiEntrySchema).default([]),
  defaultVisibility: z.enum(["private", "shared_summary", "fully_shared"]),
  hidePrivateBalancesOnShared: z.boolean(),
  requireReauthForExports: z.boolean(),
  budgetAlertThresholdPct: z.number().int().min(1).max(100),
});
