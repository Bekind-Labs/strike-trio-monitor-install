import { useRef, useState } from "react";
import { buzz, type Haptic } from "../design/haptics";
import { hasDoubleTap, type ActionResponse, type MacKey, type MacKeyGesture } from "../monitor/wire";
import claudeLogo from "../assets/mac-keys/claude-white.svg";
import chromeLogo from "../assets/mac-keys/chrome-white.svg";
import terminalLogo from "../assets/mac-keys/terminal-white.svg";
import slackLogo from "../assets/mac-keys/slack-white.svg";
import "./MacKeys.css";

// The Mac keys (#200039686): the last row of the Flip and the R1, a key per app the Mac has, in the order the runner
// gives (Claude, Chrome, Terminal, Slack). A neutral key with the app's white logo and no name (canvas "Handoff to
// code" 1); the key says what it does to a screen reader. A tap sends only which key. A key the Mac could not bring
// forward says so until its next tap. While the Mac is lost the row sits under the screen's inert, like every button.
// The Terminal key's double tap (#200039705): every tap is sent at once; a second tap within DOUBLE_TAP_MS of a tap is
// sent as "double", and the next tap starts over. The first tap needs no wait — the Mac acts on it, and the double then
// opens a new window in front of what it brought forward (spike #200039703).
const APPS: Record<MacKey, { name: string; logo: string }> = {
  claude: { name: "Claude", logo: claudeLogo },
  chrome: { name: "Chrome", logo: chromeLogo },
  terminal: { name: "Terminal", logo: terminalLogo },
  slack: { name: "Slack", logo: slackLogo },
};

export type BringForward = (key: MacKey, gesture: MacKeyGesture) => Promise<ActionResponse>;

// Android's default double-tap timeout.
export const DOUBLE_TAP_MS = 300;

type LastTap = { key: MacKey; at: number } | null;

// Which gesture a tap on key is, given the tap before it, and what to remember for the next one.
function tapGesture(last: LastTap, key: MacKey, now: number): { gesture: MacKeyGesture; remember: LastTap } {
  const double = hasDoubleTap(key) && last?.key === key && now - last.at <= DOUBLE_TAP_MS;
  return double ? { gesture: "double", remember: null } : { gesture: "tap", remember: { key, at: now } };
}

// Reads the clock at the tap, outside render.
function nextGesture(last: { current: LastTap }, key: MacKey): MacKeyGesture {
  const { gesture, remember } = tapGesture(last.current, key, Date.now());
  last.current = remember;
  return gesture;
}

// tapBuzz: the Flip's tap gives the heavy buzz, as it runs something on the Mac (#200039702); the R1's gives a tap's
// short one (#200039836). haptics.ts decides how long, and where nothing buzzes.
type Props = { keys: MacKey[] | undefined; onBring?: BringForward; tapBuzz?: Haptic };

export function MacKeys({ keys, onBring, tapBuzz = "heavy" }: Props) {
  const [failed, setFailed] = useState<MacKey | null>(null);
  const lastTap = useRef<LastTap>(null);
  if (!keys || keys.length === 0) return null;

  async function bring(key: MacKey) {
    if (!onBring) return;
    buzz(tapBuzz);
    setFailed(null);
    const reply = await onBring(key, nextGesture(lastTap, key));
    if (!reply.ok) setFailed(key);
  }

  return (
    <div className="mac-keys" role="group" aria-label="Mac keys">
      {keys.map((key) => {
        const { name, logo } = APPS[key];
        const note = failed === key ? `mac-key-failed-${key}` : undefined;
        return (
          <button key={key} type="button" className={`mac-key${note ? " mac-key-failed" : ""}`} aria-label={`Bring ${name} forward on the Mac`} aria-describedby={note} disabled={!onBring} onClick={() => void bring(key)}>
            <img className="mac-key-logo" src={logo} alt="" />
            {note && (
              <span id={note} hidden>
                {`Could not bring ${name} forward`}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
