/** The built script a page asks for, such as "assets/index-abc123.js". Null if the page has none. */
export function builtScriptName(pageHtml: string): string | null {
  return pageHtml.match(/assets\/index-[\w-]+\.js/)?.[0] ?? null;
}

/** True when the page on the server asks for a different script from the one that is running. */
export function isNewerVersion(serverPageHtml: string, runningScriptUrl: string): boolean {
  const serverScript = builtScriptName(serverPageHtml);
  return serverScript !== null && !runningScriptUrl.includes(serverScript);
}
