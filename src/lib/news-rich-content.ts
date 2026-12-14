const ALLOWED_TAGS = new Set([
  "p", "br", "strong", "b", "em", "i", "u", "ul", "ol", "li",
  "h2", "h3", "blockquote", "a", "img", "div",
]);

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function safeImageUrl(value: string) {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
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
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

/**
 * Keeps a deliberately small set of formatting tags and removes all attributes
 * except the validated URL/alt attributes needed by links and inline images.
 */
export function sanitizeNewsHtml(input: string) {
  let html = input.slice(0, 120_000);

  // Remove dangerous elements together with their contents before processing tags.
  html = html.replace(
    /<(script|style|iframe|object|embed|form|svg|math)[^>]*>[\s\S]*?<\/\1\s*>/gi,
    ""
  );
  html = html.replace(/<!--[\s\S]*?-->/g, "");

  return html.replace(
    /<\/?([a-z][a-z0-9]*)\b([^>]*)>/gi,
    (match, rawTag: string, rawAttributes: string) => {
      const tag = rawTag.toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) return "";

      const isClosing = match.startsWith("</");
      if (isClosing) {
        return ["br", "img"].includes(tag) ? "" : `</${tag}>`;
      }

      if (tag === "br") return "<br>";
      if (tag === "img") {
        const srcMatch = rawAttributes.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
        const altMatch = rawAttributes.match(/\balt\s*=\s*["']([^"']*)["']/i);
        const src = srcMatch?.[1]?.trim() ?? "";
        const alt = altMatch?.[1]?.trim() ?? "";
        if (!safeImageUrl(src)) return "";
        return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy">`;
      }

      if (tag === "a") {
        const hrefMatch = rawAttributes.match(/\bhref\s*=\s*["']([^"']+)["']/i);
        const href = hrefMatch?.[1]?.trim() ?? "";
        if (!safeLinkUrl(href)) return "";
        return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">`;
      }

      return `<${tag}>`;
    }
  );
}

export function richHtmlToText(input: string) {
  return input
    .replace(/<img\b[^>]*>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|li|h2|h3|blockquote|div)>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, "\n")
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
