const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "ul",
  "ol",
  "li",
  "h2",
  "h3",
  "blockquote",
  "a",
  "img",
  "div",
  "span",
  "font",
  // The editor uses this controlled table structure for its two-column block.
  "table",
  "tbody",
  "tr",
  "td",
]);

const VOID_TAGS = new Set(["br", "img"]);
const DANGEROUS_CONTENT_TAGS =
  /<(script|style|iframe|object|embed|form|svg|math|template|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const ALLOWED_NAMED_COLORS = new Set([
  "black",
  "white",
  "red",
  "maroon",
  "orange",
  "gold",
  "yellow",
  "green",
  "lime",
  "teal",
  "cyan",
  "blue",
  "navy",
  "purple",
  "fuchsia",
  "gray",
  "grey",
  "silver",
  "currentcolor",
]);

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function getAttribute(attributes: string, name: string): string | null {
  // Only quoted attributes are accepted. Unquoted attribute values are ignored.
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = attributes.match(
    new RegExp(`\\b${escapedName}\\s*=\\s*(["'])(.*?)\\1`, "i")
  );
  return match?.[2] ?? null;
}

function safeImageUrl(value: string) {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      (url.hostname === "firebasestorage.googleapis.com" ||
        url.hostname === "storage.googleapis.com")
    );
  } catch {
    return false;
  }
}

function safeLinkUrl(value: string) {
  try {
    const url = new URL(value);
    return (
      (url.protocol === "https:" || url.protocol === "http:") &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

/**
 * Accept only simple, inert CSS colour values. This intentionally rejects
 * CSS functions such as url(), var(), expression(), and arbitrary declarations.
 */
function safeTextColor(value: string): string | null {
  const color = value.trim().toLowerCase();

  if (/^#[0-9a-f]{3}([0-9a-f]{3})?$/.test(color)) return color;
  if (ALLOWED_NAMED_COLORS.has(color)) return color;

  const rgb = color.match(
    /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(0|1|0?\.\d+))?\s*\)$/
  );
  if (rgb) {
    const channels = rgb.slice(1, 4).map(Number);
    if (channels.every((channel) => channel >= 0 && channel <= 255)) {
      if (rgb[4] !== undefined) {
        const alpha = Number(rgb[4]);
        if (alpha < 0 || alpha > 1) return null;
      }
      return color;
    }
  }

  return null;
}

function safeStyle(rawStyle: string | null): string {
  if (!rawStyle) return "";

  const declarations = rawStyle.split(";");
  for (const declaration of declarations) {
    const separator = declaration.indexOf(":");
    if (separator < 0) continue;

    const property = declaration.slice(0, separator).trim().toLowerCase();
    const value = declaration.slice(separator + 1).trim();

    if (property !== "color") continue;
    const color = safeTextColor(value);
    if (color) return ` style="color:${escapeHtml(color)}"`;
  }

  return "";
}

/**
 * Removes unsafe markup and attributes while preserving the editor's supported
 * rich content: text colour, headings, quotes, lists, links, Storage images and
 * the CMS's two-column table block. YouTube is stored as a normal safe link;
 * the public website can turn supported YouTube links into responsive embeds.
 */
export function sanitizeNewsHtml(input: string) {
  let html = input.slice(0, 120_000);

  // Remove dangerous elements together with their contents before processing
  // ordinary tags. Comments are not meaningful article content.
  html = html.replace(DANGEROUS_CONTENT_TAGS, "");
  html = html.replace(/<!--[\s\S]*?-->/g, "");

  return html.replace(
    /<\/?([a-z][a-z0-9]*)\b([^>]*)>/gi,
    (match, rawTag: string, rawAttributes: string) => {
      const tag = rawTag.toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) return "";

      const isClosing = match.startsWith("</");
      if (isClosing) {
        return VOID_TAGS.has(tag) ? "" : `</${tag === "font" ? "span" : tag}>`;
      }

      if (tag === "br") return "<br>";

      if (tag === "img") {
        const src = getAttribute(rawAttributes, "src")?.trim() ?? "";
        const alt = getAttribute(rawAttributes, "alt")?.trim() ?? "";
        if (!safeImageUrl(src)) return "";

        return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy">`;
      }

      if (tag === "a") {
        const href = getAttribute(rawAttributes, "href")?.trim() ?? "";
        if (!safeLinkUrl(href)) return "";

        return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">`;
      }

      if (tag === "table") {
        const className = getAttribute(rawAttributes, "class")?.trim() ?? "";
        // Do not preserve arbitrary classes or styles from submitted HTML.
        return className === "news-content-columns"
          ? '<table class="news-content-columns">'
          : "<table>";
      }

      if (tag === "span") {
        return `<span${safeStyle(getAttribute(rawAttributes, "style"))}>`;
      }

      if (tag === "font") {
        // execCommand("foreColor") may output legacy <font color="..."> markup.
        const color = safeTextColor(getAttribute(rawAttributes, "color") ?? "");
        return color
          ? `<span style="color:${escapeHtml(color)}">`
          : "<span>";
      }

      // All other allowed tags are emitted without attributes. This prevents
      // event handlers, inline styles, IDs and arbitrary classes from surviving.
      return `<${tag}>`;
    }
  );
}

export function richHtmlToText(input: string) {
  return input
    .replace(/<img\b[^>]*>/gi, " ")
    .replace(/<br\s*\/?\s*>/gi, "\n")
    .replace(/<\/(p|li|h2|h3|blockquote|div|tr)>/gi, "\n")
    .replace(/<\/td>/gi, "\t")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function plainTextToNewsHtml(value: string) {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join("");
}
