export function captureViewport(document: Document): (() => void) | null {
  const view = document.defaultView;
  if (!view || document.visibilityState !== "visible" || view.scrollY <= 0)
    return null;
  const offset = view.scrollY;
  const href = view.location.href;
  const hit = document.elementFromPoint?.(
    view.innerWidth / 2,
    Math.min(140, view.innerHeight / 3),
  );
  const anchor =
    hit && !hit.closest('nav,header,dialog,[role="dialog"],[data-reader]')
      ? (hit.closest("p,h1,h2,h3,h4,li,figure,footer") ?? hit)
      : null;
  const bounds = anchor?.getBoundingClientRect();
  return () => {
    if (view.location.href !== href) return;
    const y = view.scrollY;
    const current = anchor?.isConnected ? anchor.getBoundingClientRect() : null;
    const shift =
      bounds?.height && current?.height
        ? current.top - bounds.top
        : Math.max(0, offset - y);
    if (Math.abs(shift) >= 2)
      view.scrollTo({
        top: y + shift,
        left: view.scrollX,
        behavior: "instant",
      });
  };
}
