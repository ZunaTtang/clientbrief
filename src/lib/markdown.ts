import { marked } from "marked";

const DANGEROUS_TAGS = /<\s*(script|iframe|object|embed|style|link|meta|form|input|button)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;
const DANGEROUS_SELF_CLOSING = /<\s*(script|iframe|object|embed|style|link|meta|form|input|button)\b[^>]*\/?>/gi;
const EVENT_HANDLER_ATTRS = /\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi;
const JAVASCRIPT_URLS = /(href|src)\s*=\s*("javascript:[^"]*"|'javascript:[^']*'|javascript:[^\s>]+)/gi;
const DATA_URLS = /(href|src)\s*=\s*("data:(?!image\/)[^"]*"|'data:(?!image\/)[^']*')/gi;

export function renderSafeMarkdown(markdown: string): string {
  const html = marked.parse(markdown, { async: false }) as string;
  return sanitizeHtml(html);
}

function sanitizeHtml(html: string): string {
  return html
    .replace(DANGEROUS_TAGS, "")
    .replace(DANGEROUS_SELF_CLOSING, "")
    .replace(EVENT_HANDLER_ATTRS, "")
    .replace(JAVASCRIPT_URLS, "$1=\"#\"")
    .replace(DATA_URLS, "$1=\"#\"");
}
