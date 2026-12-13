// What the phone screen shows. Demo data and the Mac runner both produce this shape,
// so the screen never knows which one feeds it. The wire format to the runner is in wire.ts.
import type { ActionResponse, MacKey, MacKeyGesture } from "./wire";
import type { DevSlot, Theme } from "./dev-colors";
export type Track = {
  product: string;
  dev: string;
  stage: string;
  // When the stage began (ms since epoch), for a stage the card shows with how long it has lasted (#200039304).
  since?: number;
  story: { number: number; title: string } | null;
  // The Dev's card colour (#200039541): its slot in its project, filled by the project's theme (#200039762).
  // Absent: the card stays gray. theme absent: Sorbet.
  color?: DevSlot;
  theme?: Theme;
  // The link that opens acceptance for this merged story (#200039654), once acceptance serves the merge. Absent while
  // it still deploys, or when the project has no acceptance address. The runner's own link records the opening.
  acceptanceUrl?: string;
  // Accept from the panel (#200039656), each present only when true: Tracker Boot says Delivered; acceptance was
  // opened for this merge through the runner's link (on the phone or the Mac); the story is Accepted — by the
  // panel, by the runner's record (the PM session then marks it Accepted in Tracker Boot), or as Tracker Boot says.
  delivered?: true;
  acceptanceOpened?: true;
  accepted?: true;
  // The story's "PR해" had nothing to see on screen (#200039690): it is checked on the Mac, so ACCEPT needs no
  // acceptance opened first, and no acceptance link is given.
  macSide?: true;
  // What to check on the Mac for a Mac-side story, when the PM session gave it with "PR해" (--check, #200039690).
  check?: string;
  // The PM's latest comment on a Delivered story, made after its merge (#200039728): its time (ms since epoch) and
  // the start of its words. REJECT? shows it as what the Dev starts again with; absent, REJECT? leaves the line out.
  comment?: { at: number; text: string };
  // Why the Dev's ready stopped before it began (#200039707), in a few words — on a "Ready stopped" card only.
  readyStopped?: string;
};

// A next action a PM session set (#200039288), from Strike Trio's next-action file format v1
// (commands/lib/next-action.mjs). product is the monitor's tag for the project, not the file's field.
// The review a decline submits (#200039292): the body the phone shows, and its sha256, which the phone sends back
// so the command submits only the body that was shown.
export type Review = { body: string; sha: string };
// preview: on the PR action only — the PR button (pr-<dev>.command, Strike Trio 2.2.0) or, before 2.2.0, the "PR해"
// sentence — the Dev's preview to open first (#200039563).
type NextActionBase = { id: string; product: string; dev: string; story: number | null; pr: number | null; text: string; createdAt: number; preview?: PreviewLink };
export type NextActionKind =
  | { kind: "command"; command: string; review?: Review }
  // inputNotEmpty: the runner sees text in the Dev's input box, so the sentence waits (#200039548).
  | { kind: "say"; say: string; inputNotEmpty?: true }
  // reason: why, when the answer names an option of a Dev's question — the phone marks it as the PM's pick (#200039396).
  // Any other answer is a reply typed into the Dev's input box like a sentence (#200039301): inputNotEmpty as for say.
  | { kind: "answer"; answer: string; reason?: string; inputNotEmpty?: true }
  | { kind: "permission"; decision: PermissionDecision; reason?: string };
export type NextAction = NextActionBase & NextActionKind;
// The Dev's preview the PR action waits for (#200039563): the address to open, built by the runner, and the commit the
// Dev pushed — null when the Mac cannot tell. Opening it is remembered per commit, so a new push locks it again.
// opened: the runner saw this push's preview opened through its /open link, e.g. in the Mac's browser (#200039579).
// open: that /open link, relative to the runner, when the push is known — the R1 opens it in its tab (#200039666).
export type PreviewLink = { url: string; sha: string | null; open?: string; opened?: true };

// A Dev session stopped and waiting for the PM (#200039297), from the session-state hook. since is when it
// stopped (ms since epoch). A permission prompt carries what it asks to do (#200039298) — the command, or the
// file and how it changes — and a question dialog what it asks, when the hook kept it for this very stop.
// more: how many characters of a very long command were left out.
// multiSelect: the Dev may pick more than one — the phone leaves those to the terminal (#200039396).
export type StopReport = { story: number; title: string; accepted?: true };
export type StopOption = { label: string; description?: string };
export type StopQuestion = { question: string; options: StopOption[]; multiSelect?: true };
export type FileChange = "create" | "edit" | "overwrite";
export type StopRequest = { kind: "run"; command: string; more?: number } | { kind: "file"; path: string; change: FileChange };
// A message stop (#200039689): the Dev ended its turn with a message that is not a report — what it said, cut to
// MAX_MESSAGE_CHARS with more saying how much was left out. It lasts until the Dev takes a new prompt.
export type Stop = {
  product: string;
  dev: string;
  kind: "permission" | "question" | "message";
  since: number;
  tool: string;
  // The hook's id for this very stop (#200039299): the PM session's helper prints it, so an answer can name it.
  id?: string;
  questions?: StopQuestion[];
  request?: StopRequest;
  message?: string;
  more?: number;
  // A message that is the report of the Dev's current Chore with nothing pushed — a spike (#200039700): accepted on
  // the panel by draining its card. accepted: the panel's Accept of it is done — in Tracker Boot, the track and the story map (#200039715).
  report?: StopReport;
  // The hook waits for the phone's answer to this very stop (#200039300) — for a question, one with single choice
  // (#200039396); absent: only the terminal can answer.
  answerable?: true;
  // The PM session's advice on this permission prompt (#200039300): a permission next action set after it stopped.
  advice?: PermissionAdvice;
  // The PM session's pick on this question (#200039396): the option its answer named, by place, with its reason.
  pick?: QuestionPick;
};
export type QuestionPick = { option: number; reason?: string };
export type PermissionDecision = "allow" | "deny";

// A permission prompt closed in the Dev's terminal with No or Esc (#200039302), until the Dev's next event.
// at is when it was answered (ms since epoch); id is the answered state's own, so the phone notes it once.
export type AnsweredAtMac = { product: string; dev: string; at: number; id: string };
export type PermissionAdvice = { decision: PermissionDecision; reason?: string };

// What the runner last did for a button press, ms since epoch: a command it opened (#200039291) or a
// sentence it typed into a Dev session (#200039290).
export type LastRun = { product: string; dev: string; at: number } & ({ command: string } | { say: string });

// A sentence the Mac holds until its Dev is at the input prompt (#200039292) — after a decline from the phone,
// "PR 리뷰 읽고 반영해줘", or any sentence pressed while its Dev was busy (#200039724). since is when it started waiting
// (ms since epoch); action is the next action it came from — it is dropped once that is no longer the Dev's.
export type HeldSentence = { product: string; dev: string; say: string; since: number; action: string };

// A product whose PM session has left a Dev's event unread for a minute (#200039420); since is when the oldest
// unread event was written (ms since epoch).
export type NotListening = { product: string; since: number };

// Absent in demo mode; set by the runner source (#200039282).
export type Connection = "connected" | "reconnecting" | "not-paired";

export type MonitorState = {
  tracks: Track[];
  connection?: Connection;
  // When the runner last answered (ms since epoch); kept while it does not answer (#200039285).
  lastSignalAt?: number;
  // The next actions not yet run on the Mac, oldest first (#200039294); absent or empty when there are none.
  nextActions?: NextAction[];
  // The Devs stopped and waiting, oldest first (#200039297); absent or empty when none is.
  stops?: Stop[];
  // Permission prompts answered with No or Esc in the terminal (#200039302); absent or empty when none is.
  answeredAtMac?: AnsweredAtMac[];
  // The Devs waiting at the input prompt (#200039290) — a sentence to any other is held until it is (#200039724).
  // Absent or empty when none is, or when the source cannot tell (demo).
  atPrompt?: { product: string; dev: string }[];
  // Sentences the Mac holds until their Dev is at the input prompt (#200039292); absent or empty when none is.
  held?: HeldSentence[];
  // The products whose PM session is not listening (#200039420); absent or empty when every one hears.
  notListening?: NotListening[];
  // What the Mac last ran from a button press; absent when nothing has.
  lastRun?: LastRun;
  // The panel reloaded for the runner's commit and still is not on it (#200039661); absent when they match or in demo.
  versionsDiffer?: true;
  // The Mac keys whose apps are installed on the Mac, in the panel's order (#200039686); absent or empty: no key row.
  macKeys?: MacKey[];
  // A new version of the runner waits to install until no Dev is stopped (#200039760); absent when none waits. The demo
  // sets it only on ?demo=held (#200039848).
  updateHeld?: true;
  // The products whose monitor files are older than the runner needs (#200039761) — "모니터 연결" again brings them up
  // to date. Absent or empty when none is; a project that records no version is told on the setup page only.
  filesOutOfDate?: string[];
  // Set by the demo source only (#200039691): the page shows demo data, and says so. The runner's source never sets it.
  demo?: true;
};

export type MonitorSource = {
  subscribe(listener: (state: MonitorState) => void): () => void;
  // Runs a pending next action on the Mac by its id (#200039291). Absent: the buttons cannot be pressed.
  // A decline also sends the sha256 of the review body it showed (#200039292).
  runAction?(id: string, reviewSha?: string): Promise<ActionResponse>;
  // Answers a permission prompt on the Mac by its stop id (#200039300). Absent: only the terminal can answer.
  answerPermission?(id: string, decision: PermissionDecision): Promise<ActionResponse>;
  // Picks an option in a Dev's question on the Mac by its stop id and the option's place (#200039396).
  answerQuestion?(id: string, option: number): Promise<ActionResponse>;
  // Accepts a Dev's delivered story on the Mac (#200039656), once its acceptance was opened. Absent: Accept is said in the PM session.
  // report: the message id, for the report of a report-only Chore (#200039700).
  acceptStory?(product: string, dev: string, story: number, report?: string): Promise<ActionResponse>;
  // Reject from the panel (#200039728): the Mac moves the tracker to Rejected and runs the Dev's ready.
  rejectStory?(product: string, dev: string, story: number): Promise<ActionResponse>;
  // Opens a Dev's acceptance in place, instead of following its link (#200039691): the demo has no acceptance of its
  // own, so its OPEN ACCEPTANCE marks it opened and stays on the scene. Absent: the link opens acceptance (the runner).
  openAcceptance?(product: string, dev: string): void;
  // Brings a Mac key's app to the front of the Mac (#200039686). Absent: the keys cannot be pressed.
  // gesture: a tap, or the Terminal key's double tap (#200039705); left out, a tap.
  bringForward?(key: MacKey, gesture?: MacKeyGesture): Promise<ActionResponse>;
};
