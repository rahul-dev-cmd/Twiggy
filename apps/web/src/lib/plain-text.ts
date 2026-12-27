/**
 * Cleans leftover Markdown markers (**, *, backticks, headings, bullet asterisks)
 * so chat bubbles always render clean plain text via React text nodes (never raw HTML).
 */
export function stripMarkdown(raw: string): string {
  return raw
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, '')
    .replace(/^[ \t]*\*[ \t]+/gm, '- ')
    .replace(/`+/g, '')
    .replace(/\*\*/g, '')
    .replace(/\*/g, '')
    .replace(/\n{3,}/g, '\n\n');
}
