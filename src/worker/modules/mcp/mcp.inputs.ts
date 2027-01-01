import { z } from "zod";

export const maxBlocks = 6;
export const maxRows = 20;

export const month = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
  .describe("A month as YYYY-MM");

export const filters = {
  from: month.optional().describe("First month of the period. Default: the first one with data"),
  to: month.optional().describe("Last month of the period, included"),
  lastMonths: z
    .number()
    .int()
    .min(1)
    .max(120)
    .optional()
    .describe("That many closed months up to the last one, in place of from and to"),
  categoryId: z
    .string()
    .max(100)
    .optional()
    .describe('ID of a category, or "none" for what has no category'),
  accountId: z.string().max(100).optional().describe("ID of an account or card"),
  type: z.enum(["all", "fixed", "variable"]).optional().describe('Default: "all"'),
};

export const search = z
  .string()
  .max(100)
  .optional()
  .describe("Part of the description, from the bank or given by the user");

export const sort = z
  .enum(["newest", "biggest"])
  .optional()
  .describe('Default: "newest". "biggest" starts from the biggest expense');

export const oneWayToSayThePeriod = ({
  from,
  to,
  lastMonths,
}: {
  from?: string | undefined;
  to?: string | undefined;
  lastMonths?: number | undefined;
}) => !lastMonths || (!from && !to);
export const oneWayMessage = {
  message: "Send either lastMonths or from and to",
  path: ["lastMonths"],
};

const title = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .optional()
  .describe("Short title in Brazilian Portuguese, without amounts. Default: one by the type");

const compareTo = z
  .strictObject({ from: month, to: month.optional().describe("Default: the same as from") })
  .optional()
  .describe("Another period to compare with, with the same filters");

// Strict, so that a number typed by the model is refused instead of being dropped without a word.
const block = z.discriminatedUnion("kind", [
  z
    .strictObject({ kind: z.literal("totals"), title, ...filters, compareTo })
    .refine(oneWayToSayThePeriod, oneWayMessage)
    .describe("The total and the monthly average of what was spent"),
  z
    .strictObject({ kind: z.literal("spending_by_month"), title, ...filters })
    .refine(oneWayToSayThePeriod, oneWayMessage)
    .describe("A bar for each month of what was spent, the last 12 of the period"),
  z
    .strictObject({
      kind: z.literal("commitments_by_month"),
      title,
      from: filters.from,
      to: month.optional(),
    })
    .describe(
      "A bar for each month of what is committed, with installments stacked over fixed bills and " +
        "subscriptions. At most 12 months. Default: 12 months from the last closed one",
    ),
  z
    .strictObject({
      kind: z.literal("breakdown"),
      by: z.enum(["category", "account"]),
      title,
      ...filters,
      compareTo,
    })
    .refine(oneWayToSayThePeriod, oneWayMessage)
    .describe("What was spent in each category, or in each account and card"),
  z
    .strictObject({
      kind: z.literal("transactions"),
      title,
      ...filters,
      search,
      sort,
      limit: z.number().int().min(1).max(maxRows).optional().describe("Default: 10"),
    })
    .refine(oneWayToSayThePeriod, oneWayMessage)
    .describe("A table of transactions, with the total of all that match"),
]);

export const viewInput = z.strictObject({
  title: title.describe("Title of the whole view, in Brazilian Portuguese. Usually not needed"),
  blocks: z.array(block).min(1).max(maxBlocks),
});

export type ViewQuery = z.infer<typeof viewInput>;
export type ViewBlock = ViewQuery["blocks"][number];
export type BlockOf<Kind extends ViewBlock["kind"]> = Extract<ViewBlock, { kind: Kind }>;
