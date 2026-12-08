/**
 * Keeps `<html data-theme>` in step with the app's own dark mode.
 *
 * AssetCare toggles dark mode with a `.dark` class on `<html>` (see `hooks/useTheme.ts`). The embedded Agentix
 * chat themes itself only from `<html data-theme='dark'>`, so without this mirror its opaque surfaces (the
 * session list, menus) would stay light while the rest of the app is dark.
 *
 * @returns a function that stops mirroring
 */
export function mirrorHostThemeToDataTheme(): () => void {
  const html = document.documentElement;
  const sync = (): void => {
    const next = html.classList.contains('dark') ? 'dark' : 'light';
    if (html.dataset.theme !== next) html.dataset.theme = next;
  };
  sync();
  const observer = new MutationObserver(sync);
  observer.observe(html, { attributes: true, attributeFilter: ['class'] });
  return () => observer.disconnect();
}

/** Current app theme, read from the `.dark` class on `<html>`. */
export function currentHostTheme(): 'light' | 'dark' {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}
