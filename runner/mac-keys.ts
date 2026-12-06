// The Mac keys (#200039686): four keys at the bottom of the panel bring Claude, Chrome, Terminal or Slack to the front
// of the Mac. The phone sends only which key (wire.ts); the apps are known here by bundle id and nothing else opens.
//   - Claude, Chrome, Slack, and a Terminal that is not running: `open -b <bundle id>` — Launch Services brings the
//     app forward, starting it first if it is not running (a fresh Terminal opens its one window; unavoidable).
//   - Terminal (#200039705, spike #200039703): one Terminal AppleScript decides and acts — not running → `open -b`;
//     not in front → `activate`, which brings every window forward in its order; in front with more than one visible
//     window → the bottom one to the top, so taps step through them and come round. A minimised window stays so and
//     is skipped. A double tap runs `do script ""` + `activate`: one new empty window in front. Terminal calls run one
//     after another, so a double lands after its tap. The script needs Automation (node → Terminal); without it the
//     running app is activated as before (NSRunningApplication: its front window only — macOS ignores "all
//     windows") and the log says the permission is missing.
//   - Which apps are installed is asked of Launch Services by bundle id (refresh); a key whose app is not is not
//     shown, and a press for it is refused.
// No shell: each tool gets its arguments as a list, and none of them comes from the phone.
import { execFile } from "node:child_process";
import { hasDoubleTap, MAC_KEYS, type ActionResponse, type MacKey, type MacKeyGesture } from "../src/monitor/wire.ts";

export type RunTool = (file: string, args: string[]) => Promise<{ ok: boolean; stdout: string }>;

const BUNDLE: Record<MacKey, string> = {
  claude: "com.anthropic.claudefordesktop",
  chrome: "com.google.Chrome",
  terminal: "com.apple.Terminal",
  slack: "com.tinyspeck.slackmacgap",
};

const NAME: Record<MacKey, string> = { claude: "Claude", chrome: "Chrome", terminal: "Terminal", slack: "Slack" };

// argv: "installed" then the bundle ids → {"<bundle id>": true|false}, from Launch Services (not Spotlight).
const INSTALLED_JXA = `ObjC.import('AppKit');
function run(argv){ const ws=$.NSWorkspace.sharedWorkspace; const out={};
 argv.slice(1).forEach(function(b){ out[b]=!ws.URLForApplicationWithBundleIdentifier(b).isNil(); });
 return JSON.stringify(out); }`;

// argv: the bundle id → activated | refused | not-running. Activates the running app only. Terminal's fallback.
const ACTIVATE_JXA = `ObjC.import('AppKit');
function run(argv){ const apps=$.NSRunningApplication.runningApplicationsWithBundleIdentifier(argv[0]);
 if(apps.count==0) return 'not-running';
 return apps.objectAtIndex(0).activateWithOptions($.NSApplicationActivateAllWindows) ? 'activated' : 'refused'; }`;

// A Terminal tap in one call → not-running | next | all. `is running` does not launch Terminal.
const TERMINAL_TAP = `if application id "${BUNDLE.terminal}" is not running then return "not-running"
tell application id "${BUNDLE.terminal}"
  if frontmost then
    set ws to every window whose visible is true and miniaturized is false
    if (count ws) > 1 then set index of (item -1 of ws) to 1
    activate
    return "next"
  end if
  activate
  return "all"
end tell`;

// A Terminal double tap: one new empty window, in front.
const TERMINAL_NEW = `tell application id "${BUNDLE.terminal}"
  do script ""
  activate
end tell`;

const TOOL_WAIT_MS = 5000;

export const runTool: RunTool = (file, args) =>
  new Promise((resolve) => execFile(file, args, { timeout: TOOL_WAIT_MS }, (error, stdout) => resolve({ ok: !error, stdout: String(stdout).trim() })));

const jxa = (script: string, args: string[]) => ["-l", "JavaScript", "-e", script, ...args];

export type MacKeys = { installed(): MacKey[]; refresh(): Promise<void>; bring(key: MacKey, gesture?: MacKeyGesture): Promise<ActionResponse> };

export function createMacKeys({ run = runTool, log }: { run?: RunTool; log: (line: string) => void }): MacKeys {
  let installed: MacKey[] = [];
  let terminalCalls: Promise<unknown> = Promise.resolve();

  async function refresh() {
    const answer = await run("/usr/bin/osascript", jxa(INSTALLED_JXA, ["installed", ...MAC_KEYS.map((key) => BUNDLE[key])]));
    if (!answer.ok) return; // Keep what was known: a slow or failed ask should not hide the keys.
    try {
      const found = JSON.parse(answer.stdout) as Record<string, unknown>;
      installed = MAC_KEYS.filter((key) => found[BUNDLE[key]] === true);
    } catch {
      // A torn answer: keep what was known.
    }
  }

  const openApp = async (key: MacKey) => (await run("/usr/bin/open", ["-b", BUNDLE[key]])).ok;

  const missingAutomation = () => log("⚠️ Automation permission for Terminal is missing — allow node → Terminal in System Settings → Privacy & Security → Automation");

  // Without Automation: activate the running app (its front window), or open it.
  async function activateTerminal(): Promise<boolean> {
    const answer = await run("/usr/bin/osascript", jxa(ACTIVATE_JXA, [BUNDLE.terminal]));
    if (answer.ok && answer.stdout === "activated") return true;
    return answer.ok && answer.stdout === "not-running" ? openApp("terminal") : false;
  }

  async function terminal(gesture: MacKeyGesture): Promise<boolean> {
    const answer = await run("/usr/bin/osascript", ["-e", gesture === "double" ? TERMINAL_NEW : TERMINAL_TAP]);
    if (!answer.ok) {
      missingAutomation();
      return gesture === "double" ? false : activateTerminal();
    }
    return answer.stdout === "not-running" ? openApp("terminal") : true;
  }

  // One Terminal call at a time, in the order pressed; a failed call does not hold up the next.
  function inTurn(gesture: MacKeyGesture): Promise<boolean> {
    const call = terminalCalls.then(() => terminal(gesture));
    terminalCalls = call.catch(() => undefined);
    return call;
  }

  const bringForward = (key: MacKey, gesture: MacKeyGesture) => (key === "terminal" ? inTurn(gesture) : openApp(key));

  return {
    installed: () => installed,
    refresh,
    async bring(key, gesture = "tap") {
      if (!installed.includes(key)) {
        log(`⚠️ Refused to bring ${NAME[key]} forward: not installed on this Mac`);
        return { ok: false, error: "not-allowed" };
      }
      if (gesture === "double" && !hasDoubleTap(key)) {
        log(`⚠️ Refused a double tap for ${NAME[key]}: only Terminal has one`);
        return { ok: false, error: "not-allowed" };
      }
      if (!(await bringForward(key, gesture))) {
        log(`❌ Could not bring ${NAME[key]} forward`);
        return { ok: false, error: "failed" };
      }
      return { ok: true };
    },
  };
}
