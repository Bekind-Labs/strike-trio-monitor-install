// Full screen in the browser (#200039313). Two ways to be in it: the installed app opened with
// display "fullscreen" (manifest), or a Chrome tab that went full screen from the start tap.
export type FullScreen = { isOn(): boolean; enter(): Promise<void> };

type Page = Pick<Window, "document" | "matchMedia">;

// Takes the window whole: matchMedia called off its window throws "Illegal invocation".
export function browserFullScreen(page: Page): FullScreen {
  return {
    // `!= null`: a browser without the Fullscreen API (iPhone Safari) leaves fullscreenElement undefined.
    isOn: () => page.document.fullscreenElement != null || page.matchMedia("(display-mode: fullscreen)").matches,
    enter: () => {
      const root = page.document.documentElement;
      if (typeof root.requestFullscreen !== "function") return Promise.reject(new Error("Full screen is not supported here"));
      return root.requestFullscreen({ navigationUI: "hide" });
    },
  };
}
