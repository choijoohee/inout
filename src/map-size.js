// Observe the fixed outer frame, never the SDK-managed inner node.
export function observeMapFrame(frame, host, map, maps) {
  let width = host.clientWidth;
  let height = host.clientHeight;
  let raf = 0;
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const w = frame.clientWidth;
      const h = frame.clientHeight;
      if (w <= 0 || h <= 0 || (w === width && h === height)) return;
      width = w;
      height = h;
      map.setSize(new maps.Size(w, h));
    });
  });
  observer.observe(frame);
  return () => {
    observer.disconnect();
    cancelAnimationFrame(raf);
  };
}
