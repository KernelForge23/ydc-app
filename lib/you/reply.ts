import { z } from "zod";

/** Only ordinary web links are ever passed on. */
export const webUrl = z.url({ protocol: /^https?$/ });

/** A text field that may be missing, null or the wrong type. */
export const looseText = z.string().catch("");

/** Keeps the good items of a list and drops the broken ones, so one never spoils the rest. */
export function goodItems<T>(item: z.ZodType<T>) {
  return z
    .array(z.unknown())
    .nullish()
    .transform((list) =>
      (list ?? []).flatMap((entry) => {
        const checked = item.safeParse(entry);
        return checked.success ? [checked.data] : [];
      }),
    );
}

/** A list of texts, without blanks. */
export const textList = goodItems(z.string().trim().min(1));
