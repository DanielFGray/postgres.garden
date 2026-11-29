// pev2's pure formatters. No vue, no DOM — these turn numbers, arrays and
// prop values into strings. The two prop types that render through Vue apps
// (sortGroups, jit) live in the renderer's filters, not here.
import _ from "lodash";

export function duration(value: number | undefined): string {
  if (value === undefined) {
    return "-";
  }
  if (value < 0) {
    console.error(`
      Duration is negative. This is probably a bug.
      Please report it at https://github.com/dalibo/pev2.
    `);
  }
  const result: string[] = [];
  let denominator: number = 1000 * 60 * 60 * 24;
  const days = Math.floor(value / denominator);
  if (days) {
    result.push(days + "d");
  }
  let remainder = value % denominator;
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
  result.push(milliseconds.toLocaleString() + "ms");

  return result.slice(0, 2).join(" ");
}

export function cost(value: number | undefined): string {
  if (value === undefined) {
    return "N/A";
  }
  return value.toLocaleString(undefined, { minimumFractionDigits: 2 });
}

export function rows(value: number | undefined): string {
  if (value === undefined) {
    return "N/A";
  }
  return value.toLocaleString();
}

export function loops(value: number | undefined): string {
  if (value === undefined) {
    return "N/A";
  }
  return value.toLocaleString();
}

export function factor(value: number): string {
  const f: string = parseFloat(value.toPrecision(2)).toLocaleString();
  const compiled = _.template("${f}&nbsp;&times;");
  return compiled({ f });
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

export function kilobytes(value: number): string {
  return formatBytes(value * 1024);
}

export function bytes(value: number): string {
  return formatBytes(value);
}

export function formatBytes(value: number, precision = 2) {
  const k = 1024;
  const dm = precision < 0 ? 0 : precision;
  const units = ["Bytes", "kB", "MB", "GB", "TB", "PB", "EB", "ZB", "YB"];
  const i = Math.floor(Math.log(value) / Math.log(k));
  const compiled = _.template("${value} ${unit}");
  const valueString = parseFloat((value / Math.pow(k, i)).toPrecision(dm)).toLocaleString();
  return compiled({ value: valueString, unit: units[i] });
}

export function blocksAsBytes(value: number): string {
  return value ? formatBytes(value * 8 * 1024) : "";
}

export function blocks(value: number, asHtml = false): string {
  asHtml = !!asHtml;
  if (!value) {
    return "";
  }
  let r = value.toLocaleString();
  if (asHtml) {
    r += `<br><small>${blocksAsBytes(value)}</small>`;
  }
  return r;
}

export function percent(value: number): string {
  if (isNaN(value)) {
    return "-";
  }
  return _.round(value * 100) + "%";
}

export function list(value: string[] | string): string {
  if (typeof value === "string") {
    value = value.split(/\s*,\s*/);
  }
  const compiled = _.template(
    "<% _.forEach(lines, function(line) { %><li><%= line %></li><% }); %>",
  );
  return '<ul class="list-unstyled mb-0">' + compiled({ lines: value }) + "</ul>";
}

export function transferRate(value: number): string {
  if (!value) {
    return "";
  }
  return blocksAsBytes(value) + "/s";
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
