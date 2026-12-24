/** Scrolls the page back so that a list starts right under the bar pinned above it. It never scrolls down. */
export function showStart(list: HTMLElement, pinned: HTMLElement) {
  const hidden = pinned.getBoundingClientRect().bottom - list.getBoundingClientRect().top
  if (hidden > 0) scrollBy(0, -hidden)
}
