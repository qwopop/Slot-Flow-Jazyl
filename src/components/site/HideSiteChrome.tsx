/**
 * Agency white-label (#216): hides the SlotFlow header and footer (the site logo, menu and links) on the page that
 * renders it. The [lang] layout stays static for every other page; only the dynamic create and dashboard pages
 * render this, and only for a valid pilot code or a bot with hide_branding.
 */
export function HideSiteChrome() {
  return <style>{"[data-site-chrome]{display:none!important}"}</style>;
}
