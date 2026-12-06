import { DateTime } from "effect";

export function formatDate(date: Date) {
  return DateTime.formatLocal(DateTime.fromDateUnsafe(date), {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}
