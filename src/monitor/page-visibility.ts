// The browser pauses timers while the page is hidden (screen off, another app in front). The runner
// source uses this to re-check the Mac the moment the page is back (#200039285, spike #200039281).
type PageDocument = EventTarget & { visibilityState: DocumentVisibilityState };

export function onPageVisible(doc: PageDocument) {
  return (listener: () => void) => {
    const handle = () => doc.visibilityState === "visible" && listener();
    doc.addEventListener("visibilitychange", handle);
    return () => doc.removeEventListener("visibilitychange", handle);
  };
}
