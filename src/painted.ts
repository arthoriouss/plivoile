/**
 * Resolves once the browser has painted, so that a progress state is on
 * screen before work that holds the page. A hidden window never paints: the
 * delay takes over.
 */
export function painted() {
  return new Promise<void>((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve));
    setTimeout(resolve, 100);
  });
}
