// The panel in Jelly, the R1's browser, reached over the cable (#200039663). Jelly's WebView opens a DevTools
// socket (webview_devtools_remote_<pid>, checked on the R1 2026-12-04); `adb forward` brings it to a port on this
// Mac's loopback for as long as one question takes (#200039699). Through it the runner asks the page in front — the panel, or a Dev's preview opened in its tab
// (#200039666) — whether it is full screen, asks it to go full screen as if it were tapped (a page may go full
// screen only from a gesture), and sends a page that is not the panel back to the panel.
// No Jelly running (the Flip, which keeps the panel in Chrome) = no panel to reach.
import type { RunAdb } from "./adb-watch.ts";
import type { FrontPage, PanelBrowser } from "./r1-full-screen.ts";

export type Evaluate = (wsUrl: string, expression: string, options: { userGesture: boolean }) => Promise<unknown>;
type FetchJson = (url: string) => Promise<unknown>;

const JELLY = "org.lineageos.jelly";
// Jelly's own window: the tab in front, with or without its address bar and keyboard (the keyboard does not take
// the focus). Any other app or a system prompt has a window of another name. Jelly's own prompt (a page's alert)
// is a window of its own too, but with the same name — only its type tells it apart (checked on the R1 2026-12-04).
const JELLY_WINDOW = `${JELLY}/${JELLY}.MainActivity`;
// KEPT marks a page whose full screen the keeper gave: it lives as long as the page, so a new load starts unmarked.
const KEPT = "__strikeTrioKeptFullScreen";
const ASK_PAGE = `({ fullScreen: document.fullscreenElement != null, kept: window.${KEPT} === true })`;
const GO_FULL_SCREEN = `document.documentElement.requestFullscreen({ navigationUI: "hide" }).then(() => (window.${KEPT} = true), () => false)`;

type Target = { id?: string; type?: string; url?: string; description?: string; webSocketDebuggerUrl?: string };

const isInFront = (target: Target) => {
  try {
    const { visible, attached } = JSON.parse(target.description ?? "{}");
    return visible === true && attached === true;
  } catch {
    return false;
  }
};

// `dumpsys window` prints "mCurrentFocus=Window{<id> u0 <package>/<activity>}" for the window with the focus, and
// further down a block per window: "Window #N Window{<id> …}:" followed by its attributes, with "ty=<type>".
// An activity's own window is BASE_APPLICATION; a dialog over it is APPLICATION.
function jellyHasFocus(result: { ok: boolean; stdout: string }): boolean {
  const focus = /mCurrentFocus=Window\{(\S+) \S+ ([^}\s]+)\}/.exec(result.stdout);
  if (!result.ok || !focus || focus[2] !== JELLY_WINDOW) return false;
  return windowTypeOf(result.stdout, focus[1]) === "BASE_APPLICATION";
}

// The "ty=" of the window with this id, from its block in the dump; null when the dump has no such block.
function windowTypeOf(dump: string, id: string): string | null {
  const block = dump.split("\n  Window #").slice(1).find((each) => each.split("\n")[0].includes(`Window{${id} `));
  return block ? (/\bty=(\w+)/.exec(block)?.[1] ?? null) : null;
}

function isPage(value: unknown): value is { fullScreen: boolean; kept?: boolean } {
  const page = value as { fullScreen?: unknown } | null;
  return typeof page?.fullScreen === "boolean";
}

export function createJellyBrowser({ run, port, fetchJson, evaluate }: { run: RunAdb; port: number; fetchJson: FetchJson; evaluate: Evaluate }): PanelBrowser {
  const panelUrl = `http://localhost:${port}/`;

  // The tab in front of Jelly's window, handed to `ask` while its DevTools socket is forwarded to a Mac port — and
  // only then (#200039699): that port answers any process on the Mac, which could read the panel page and the
  // pairing token in it. So each use forwards anew and removes the forward as soon as it is done, whatever happened.
  // Only with nothing over the tab: never another app, never a prompt. A tab behind it may still say it is visible;
  // only the one in front is attached to the window.
  async function withFrontTarget<T>(serial: string, none: T, ask: (target: Target) => Promise<T>): Promise<T> {
    const on: RunAdb = (args) => run(["-s", serial, ...args]);
    try {
      const pidof = await on(["shell", "pidof", JELLY]);
      const pid = pidof.ok ? pidof.stdout.trim().split(/\s+/)[0] : "";
      if (!pid) return none;
      await removeLeftForwards(on, serial);
      const local = await forwardNew(on, `localabstract:webview_devtools_remote_${pid}`);
      if (!local) return none;
      try {
        if (!jellyHasFocus(await on(["shell", "dumpsys", "window"]))) return none;
        const targets = await fetchJson(`http://127.0.0.1:${local}/json`);
        const target = Array.isArray(targets) ? (targets as Target[]).find((each) => each.type === "page" && isInFront(each) && each.webSocketDebuggerUrl) : undefined;
        return target ? await ask(target) : none;
      } finally {
        await on(["forward", "--remove", `tcp:${local}`]);
      }
    } catch {
      return none;
    }
  }

  // A forward to a Jelly socket that an earlier runner left open (it stopped mid-use, or predates #200039699).
  // adb's own list is asked, never the runner's memory: pulling the cable drops every forward (#200039667).
  async function removeLeftForwards(on: RunAdb, serial: string) {
    const list = await on(["forward", "--list"]);
    if (!list.ok) return;
    for (const line of list.stdout.split("\n")) {
      const [onDevice, local, to] = line.trim().split(/\s+/);
      if (onDevice === serial && /^tcp:\d+$/.test(local ?? "") && to?.startsWith("localabstract:webview_devtools_remote_")) await on(["forward", "--remove", local]);
    }
  }

  async function forwardNew(on: RunAdb, remote: string): Promise<string | null> {
    const made = await on(["forward", "tcp:0", remote]);
    const local = made.stdout.trim();
    return made.ok && /^\d+$/.test(local) ? local : null;
  }

  const isPanel = (target: Target) => target.url?.startsWith(panelUrl) === true;

  return {
    front: (serial) =>
      withFrontTarget<FrontPage | null>(serial, null, async (target) => {
        const page = await evaluate(target.webSocketDebuggerUrl!, ASK_PAGE, { userGesture: false }).catch(() => null);
        if (!isPage(page)) return null;
        if (isPanel(target)) return { panel: true, fullScreen: page.fullScreen };
        return { panel: false, id: `${target.id} ${target.url}`, fullScreen: page.fullScreen, kept: page.kept === true };
      }),
    async enterFullScreen(serial) {
      const entered = await withFrontTarget(serial, false, async (target) => (await evaluate(target.webSocketDebuggerUrl!, GO_FULL_SCREEN, { userGesture: true }).catch(() => false)) === true);
      if (entered) await run(["-s", serial, "shell", "input", "keyevent", "KEYCODE_TAB"]);
      return entered;
    },
    // In place of the page in front, so back does not return to it.
    backToPanel: (serial) =>
      withFrontTarget(serial, false, async (target) => {
        if (isPanel(target)) return false;
        return (await evaluate(target.webSocketDebuggerUrl!, `location.replace(${JSON.stringify(panelUrl)})`, { userGesture: false }).catch(() => false)) !== false;
      }),
  };
}

// The real ones: Node 24 has fetch and WebSocket built in. Each has a time limit, so a hung socket never stalls the watch.
const LIMIT_MS = 3000;

export const fetchDevtoolsJson: FetchJson = async (url) => (await fetch(url, { signal: AbortSignal.timeout(LIMIT_MS) })).json();

// One Runtime.evaluate over the page's DevTools socket (Chrome DevTools Protocol); the value it returns, by value.
export const evaluateOverDevtools: Evaluate = (wsUrl, expression, { userGesture }) =>
  new Promise((resolve, reject) => {
    const socket = new WebSocket(wsUrl);
    const timer = setTimeout(() => finish(() => reject(new Error("DevTools did not answer"))), LIMIT_MS);
    function finish(settle: () => void) {
      clearTimeout(timer);
      socket.close();
      settle();
    }
    socket.addEventListener("error", () => finish(() => reject(new Error("DevTools socket failed"))));
    socket.addEventListener("open", () =>
      socket.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, userGesture, awaitPromise: true, returnByValue: true } })),
    );
    socket.addEventListener("message", (event) => {
      const reply = JSON.parse(String(event.data)) as { id?: number; result?: { result?: { value?: unknown } } };
      if (reply.id === 1) finish(() => resolve(reply.result?.result?.value));
    });
  });
