/**
 * Input sanitization utility.
 * Strips dangerous HTML/script markup and control characters without mangling
 * punctuation or code syntax in JSON APIs.
 */

/**
 * Remove script/style blocks and strip HTML tags from a string.
 */
export function stripHtmlTags(input: string): string {
  return input
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<\/?[a-z][^>]*>/gi, '');
}

/**
 * Strip ASCII control characters (preserving tabs and newlines).
 */
function stripControlChars(input: string): string {
  return input.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
}

/**
 * Sanitize plain-text user input (bios, posts, comments, reports) for JSON storage.
 */
export function sanitize(input: string): string {
  if (typeof input !== 'string') {
    return '';
  }
  return stripControlChars(stripHtmlTags(input)).trim();
}

/**
 * Sanitize chat messages. Preserves code syntax when contentType is 'code'.
 */
export function sanitizeChatMessage(input: string, contentType: string = 'text'): string {
  if (typeof input !== 'string') {
    return '';
  }
  const cleaned = stripControlChars(input);
  if (contentType === 'code') {
    return cleaned.trim();
  }
  return stripHtmlTags(cleaned).trim();
}
