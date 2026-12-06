// Vendored from pev2 (a Vue app, not Effect code): the Effect language
// service's rules about globals do not apply to it.
// @effect-diagnostics globalJson:off
// @effect-diagnostics globalDate:off
// @effect-diagnostics globalConsole:off
// pev2's pure formatters. No vue, no DOM — these turn numbers, arrays and
// prop values into strings. The two prop types that render through Vue apps
// (sortGroups, jit) live in the renderer's filters, not here.
//
// The prop formatters take `unknown`, as upstream's do: the renderer's
// formatter map is keyed by prop and stores `(value: unknown) => string`, and
// a narrower parameter would not be assignable to it. Each one narrows the
// value itself.
import _ from "lodash";

export function duration(value: unknown): string {
  if (value === undefined) {
    return "-";
  }
  const ms = value as number;
  if (ms < 0) {
    console.error(`
      Duration is negative. This is probably a bug.
      Please report it at https://github.com/dalibo/pev2.
    `);
  }
  const result: string[] = [];
  let denominator: number = 1000 * 60 * 60 * 24;
  const days = Math.floor(ms / denominator);
  if (days) {
    result.push(days + "d");
  }
  let remainder = ms % denominator;
  denominator /= 24;
  const hours = Math.floor(remainder / denominator);
  if (hours) {
    result.push(hours + "h");
  }
  remainder = remainder % denominator;
  denominator /= 60;
  const minutes = Math.floor(remainder / denominator);
  if (minutes) {
    result.push(minutes + "m");
  }
  remainder = remainder % denominator;
  denominator /= 60;
  const seconds = Math.floor(remainder / denominator);
  if (seconds) {
    result.push(seconds + "s");
  }
  remainder = remainder % denominator;
  const milliseconds = parseFloat(remainder.toPrecision(3));
  if (milliseconds) {
    result.push(milliseconds.toLocaleString() + "ms");
  }

  if (result.length === 0) {
    return "0ms";
  }

  return result.slice(0, 2).join(" ");
}

export function cost(value: unknown): string {
  if (value === undefined) {
    return "N/A";
  }
  return (value as number).toLocaleString(undefined, { minimumFractionDigits: 2 });
}

export function rows(value: unknown): string {
  if (value === undefined) {
    return "N/A";
  }
  return (value as number).toLocaleString();
}

export function loops(value: unknown): string {
  if (value === undefined) {
    return "N/A";
  }
  return (value as number).toLocaleString();
}

export function factor(value: unknown): string {
  const f: string = parseFloat((value as number).toPrecision(2)).toLocaleString();
  return `${f}&nbsp;&times;`;
}

export function keysToString(value: string[] | string): string {
  if (!(value instanceof Array)) {
    value = [value];
  }
  value = _.map(value, (v) => _.escape(v.replace(/(^\(|\)$)/g, "")));
  return value.join(", ");
}

export function sortKeys(sort: string[], presort: string[] | undefined): string {
  return _.map(sort, (v) => {
    let result = _.escape(v);
    if (presort) {
      result +=
        presort.indexOf(v) !== -1 ? '&nbsp;<span class="text-body-tertiary">(presort)</span>' : "";
    }
    return result;
  }).join(", ");
}

export function truncate(text: string, length: number, clamp: string): string {
  clamp = clamp || "...";
  return text.length > length ? text.slice(0, length) + clamp : text;
}

export function kilobytes(value: unknown): string {
  return formatBytes((value as number) * 1024);
}

export function bytes(value: unknown): string {
  return formatBytes(value);
}

export function formatBytes(value: unknown, precision = 2) {
  const n = value as number;
  if (n === 0) {
    return "0 kB";
  }
  const k = 1024;
  const dm = precision < 0 ? 0 : precision;
  const units = ["B", "kB", "MB", "GB", "TB", "PB", "EB", "ZB", "YB"];
  const i = Math.floor(Math.log(n) / Math.log(k));
  const raw = n / Math.pow(k, i);
  const valueString =
    raw % 1 === 0 ? raw.toLocaleString() : parseFloat(raw.toPrecision(dm)).toLocaleString();
  return `${valueString} ${units[i]}`;
}

export function blocksAsBytes(value: number): string {
  return value ? formatBytes(value * 8 * 1024) : "";
}

export function blocks(value: unknown, asHtml = false): string {
  asHtml = !!asHtml;
  const n = value as number;
  if (!n) {
    return "";
  }
  let r = n.toLocaleString();
  if (asHtml) {
    r += `<br><small>${blocksAsBytes(n)}</small>`;
  }
  return r;
}

export function percent(value: number): string {
  if (isNaN(value)) {
    return "-";
  }
  return _.round(value * 100) + "%";
}

export function list(value: unknown): string {
  if (value == undefined) {
    return "";
  }
  const lines =
    typeof value === "string"
      ? value.split(/\s*,\s*/)
      : typeof value === "number"
        ? [value]
        : value;

  if (!Array.isArray(lines)) {
    throw new Error(`Expected string or array of strings, got ${typeof value}`);
  }

  const items = lines.map((line) => `<li>${_.escape(line)}</li>`).join("");

  return `<ul class="list-unstyled mb-0">${items}</ul>`;
}

export function transferRate(value: unknown): string {
  const n = value as number;
  if (!n) {
    return "";
  }
  return blocksAsBytes(n) + "/s";
}

export function durationClass(i: number): string {
  let c;
  if (i > 90) {
    c = 4;
  } else if (i > 40) {
    c = 3;
  } else if (i > 10) {
    c = 2;
  }
  if (c) {
    return "c-" + c;
  }
  return "";
}
