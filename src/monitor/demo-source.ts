import type { MonitorSource, MonitorState, NextAction, Stop, Track } from "./types";
import { colouredByPlace, type Theme } from "./dev-colors";
import { MAC_KEYS } from "./wire";
import { firstOn, readyStoppedTracks, roadTracks, startingTracks } from "./demo-stages";
import { playChanges } from "./demo-changes";

// Fake only (story #200039312): no real project names, PR titles or people.
// ada pushed and is waiting for the preview check (#200039379), cy's PR is open for the code review (#200039384).
// hal's preview has been deploying for two minutes, ivy's turned ready a minute ago (#200039304).
// lee's PR CI has run for six minutes, mo's passed a minute ago and nia's failed two minutes ago (#200039303).
// jo's merge has been deploying to acceptance for four minutes, kit's is ready to accept since a minute ago (#200039305);
// kit's link opens the demo's own page, as the runner's /open-acceptance would open the project's acceptance (#200039654).
// Each Dev takes its slot by its place in its product, as the runner does (#200039541). APP-A sets no theme and so is
// Sorbet, APP-B is Mint, APP-C Volt and APP-D Flare, so the preview shows all four themes side by side (#200039762,
// #200040026).
const DEMO_THEMES: Partial<Record<string, Theme>> = { "APP-B": "mint", "APP-C": "volt", "APP-D": "flare" };
const themed = (tracks: Track[]): Track[] => tracks.map((track) => (DEMO_THEMES[track.product] ? { ...track, theme: DEMO_THEMES[track.product] } : track));
const demoTracks = (now: number): Track[] => themed(colouredByPlace([
  { product: "APP-A", dev: "ada", stage: "Pushed", story: { number: 1201, title: "Create an invite link" } },
  { product: "APP-A", dev: "bo", stage: "Idle", story: null },
  { product: "APP-A", dev: "hal", stage: "Preview deploy", since: now - 2 * 60_000, story: { number: 1207, title: "Resend an expired invite" } },
  { product: "APP-B", dev: "cy", stage: "PR open", story: { number: 3105, title: "Export monthly report" } },
  { product: "APP-B", dev: "dex", stage: "Assigned", story: { number: 3106, title: "Filter reports by team" } },
  { product: "APP-B", dev: "ivy", stage: "Preview ready", since: now - 60_000, story: { number: 3110, title: "Schedule the monthly report" } },
  { product: "APP-B", dev: "lee", stage: "CI running", since: now - 6 * 60_000, story: { number: 3112, title: "Email the monthly report" } },
  { product: "APP-B", dev: "mo", stage: "CI passed", since: now - 60_000, story: { number: 3114, title: "Pick report columns" } },
  { product: "APP-B", dev: "nia", stage: "CI failed", since: now - 2 * 60_000, story: { number: 3115, title: "Download the report as CSV" } },
  { product: "APP-C", dev: "eve", stage: "Merged", story: { number: 507, title: "Sort results by date" } },
  { product: "APP-C", dev: "jo", stage: "Acceptance deploy", since: now - 4 * 60_000, story: { number: 509, title: "Keep the sort when paging" } },
  { product: "APP-C", dev: "kit", stage: "Ready to accept", since: now - 60_000, story: { number: 511, title: "Search by tag" }, acceptanceUrl: "./" },
  { product: "APP-C", dev: "fay", stage: "Developing", story: { number: 512, title: "Remember the last search" } },
  { product: "APP-C", dev: "gus", stage: "Status unknown", story: { number: 519, title: "Show recent searches" } },
  { product: "APP-D", dev: "ola", stage: "Developing", story: { number: 64, title: "Tag a note" } },
  { product: "APP-D", dev: "pip", stage: "Assigned", story: { number: 65, title: "Pin a note to the top" } },
]));

// A review long enough to scroll on the phone (#200039292).
const DEMO_REVIEW = [
  "Two things to fix before this can merge:",
  "",
  "1. The report filter drops teams with no members.",
  "   Keep them in the list and show 0 reports.",
  "",
  "2. The date column sorts as text.",
  "   Sort by the date itself so 2026-12-10 comes after 2026-12-09.",
  "",
  "Smaller:",
  "- Rename `filterRows` to `filterByTeam`.",
  "- The empty state still says \"No data\"; use \"No reports for this team\".",
  "",
  "Tests: add one for a team with no members.",
].join("\n");

// Four pending, oldest first, so the preview shows several waiting — the cards mark them (#200039659). The oldest is
// #200039288's own example; all are set a few minutes before the page opened. ada's "PR해" waits until its preview
// is opened (#200039563) — here the demo's own ?demo=answered page.
const demoNextActions = (now: number): NextAction[] => [
  { id: "ada-demo", product: "APP-A", dev: "ada", story: 1201, pr: null, text: "Preview passed — open a PR", createdAt: now - 7 * 60_000, kind: "say", say: "PR해", preview: { url: "./?demo=answered", sha: "0".repeat(40) } },
  { id: "cy-demo", product: "APP-B", dev: "cy", story: 3105, pr: 41, text: "Review passed — approve and merge", createdAt: now - 4 * 60_000, kind: "command", command: "approve-and-merge-cy.command" },
  { id: "fay-demo", product: "APP-C", dev: "fay", story: 512, pr: null, text: "Answer to: which storage to use", createdAt: now - 2 * 60_000, kind: "answer", answer: "Keep it in local storage for now." },
  {
    id: "dex-demo",
    product: "APP-B",
    dev: "dex",
    story: 3106,
    pr: 44,
    text: "Review: 2 fixes — decline",
    createdAt: now - 60_000,
    kind: "command",
    command: "decline-dex.command",
    review: { body: DEMO_REVIEW, sha: "0".repeat(64) },
  },
];

// cy and fay stopped at permission prompts, ada at a question (#200039297): the preview shows the permissions
// first, with "+2 more", and every card says how long it has waited. cy's command is long enough to wrap on the
// Flip5, and fay creates a file (#200039298). Both can be answered from the phone; cy's PM session advised,
// fay's has not yet (#200039300). ada's question is answered by picking an option, the PM's pick marked (#200039396).
const demoStops = (now: number): Stop[] => [
  {
    product: "APP-B",
    dev: "cy",
    kind: "permission",
    since: now - 3 * 60_000,
    tool: "Bash",
    id: "demo-cy",
    request: { kind: "run", command: "npm install date-fns@4 && npx vitest run src/reports/monthly-export.test.ts --reporter=verbose 2>&1 | tail -40" },
    answerable: true,
    advice: { decision: "allow", reason: "The story adds date-fns; the lockfile change is expected" },
  },
  {
    product: "APP-C",
    dev: "fay",
    kind: "permission",
    since: now - 2 * 60_000,
    tool: "Write",
    id: "demo-fay",
    request: { kind: "file", path: "src/search/recent-searches.ts", change: "create" },
    answerable: true,
  },
  {
    product: "APP-A",
    dev: "ada",
    kind: "question",
    since: now - 60_000,
    tool: "AskUserQuestion",
    id: "demo-ada",
    questions: [
      {
        question: "Should the invite link expire?",
        options: [
          { label: "After 7 days", description: "A forwarded link stops working after a week; the owner can send a new one" },
          { label: "Never", description: "The link works until the owner turns invites off" },
        ],
      },
    ],
    answerable: true,
    pick: { option: 0, reason: "The story's AC asks for links that do not live forever" },
  },
];

// ?demo=asked (#200039689): ada ended its turn with a message that is not a report — it stopped to ask instead of
// force-pushing — 16 minutes ago. Nothing else waits, so the preview shows its card waiting and what it said.
const ASKED_MESSAGE = [
  "#200039684 push가 막혔습니다 — dev-ada에 지난 스파이크 커밋이 남아 있어 fast-forward가 안 됩니다.",
  "",
  "force push는 금지라 멈췄습니다. 둘 중 하나를 정해 주세요:",
  "1. 스파이크 커밋을 git revert로 되돌리고 push",
  "2. PM 세션이 dev-ada를 main에 맞춘 뒤 다시 push",
].join("\n");
const askedStop = (now: number): Stop => ({ product: "APP-A", dev: "ada", kind: "message", since: now - 16 * 60_000, tool: "", id: "demo-ada-asked", message: ASKED_MESSAGE });

// ?demo=asked-answered (#200039730): ada stopped with a long message 16 minutes ago, and the PM session has since left
// ada its answer — the sentence to press under the message. Long enough that the message scrolls above the button.
const ANSWERED_MESSAGE = [
  "#200039728 막혔습니다 — 스토리 노트에 보드 이름이 없어 어느 캔버스를 따라야 할지 정할 수 없습니다.",
  "",
  "지금 확인한 것:",
  "1. 노트는 \"R1Choose\"만 말하고, 캔버스에는 같은 이름의 보드가 둘 있습니다.",
  "2. 하나는 REJECT를 Peach 700으로, 다른 하나는 Cloud 400으로 칠합니다.",
  "3. 두 보드의 drain 시간도 다릅니다 (1.5초 / 2초).",
  "4. Flip 쪽 accept 카드는 첫 번째 보드와 맞습니다.",
  "",
  "제 추측은 첫 번째 보드가 최신이라는 것이지만, 추측으로 만들지 않으려고 멈췄습니다.",
  "",
  "필요한 것:",
  "- 따를 보드 이름을 스토리 노트에 적어 주세요.",
  "- 다른 보드는 지워도 되는지도 알려 주시면 push 보고에 차이 목록을 맞춰 적겠습니다.",
  "",
  "노트가 바뀌면 바로 이어서 하겠습니다.",
].join("\n");
const answeredAskStop = (now: number): Stop => ({ product: "APP-A", dev: "ada", kind: "message", since: now - 16 * 60_000, tool: "", id: "demo-ada-asked-answered", message: ANSWERED_MESSAGE });
const answerForAda = (now: number): NextAction => ({
  id: "ada-demo-answer",
  product: "APP-A",
  dev: "ada",
  story: 1201,
  pr: null,
  text: "The board names are in the notes now",
  createdAt: now - 3 * 60_000,
  kind: "say",
  say: "#200039728 코멘트 읽고 반영해줘",
});

// ?demo=accept-report (#200039700): ada's current story is a spike — a Chore with nothing pushed — and ada ended its
// turn with the spike's report, so the preview shows the report to accept by draining it on the Flip and the R1.
const SPIKE = { number: 1207, title: "Spike: can invites expire without a cron job?" };
const SPIKE_REPORT = [
  "Spike #1207 result — report on spike/1207.",
  "",
  "Invites can expire without a cron job: the link checks its own expiry when opened.",
  "No new table is needed; one column (expires_at) on invites is enough.",
  "Draft AC for the follow-up: an invite older than 7 days says it expired, and the owner can send a new one.",
].join("\n");
const reportTracks = (tracks: Track[]) => firstOn("APP-A", tracks).map((track) => (track.dev === "ada" ? { ...track, stage: "Developing", story: SPIKE } : track));
const reportStop = (now: number): Stop => ({ product: "APP-A", dev: "ada", kind: "message", since: now - 4 * 60_000, tool: "", id: "demo-ada-report", message: SPIKE_REPORT, report: { story: SPIKE.number, title: SPIKE.title } });

// ?demo=merge-report (#200039950): cy opened PR #41 and ended its turn with the PR report, and the PM session has since
// left cy the merge — so the preview shows the merge under the report on the Flip and in the R1's bar.
const CY_PR_REPORT = ["🔀 cy — #3105 PR opened", "PR: #41 Export monthly report", "CI: ✅ passed", "→ Code review requested in the PM session"].join("\n");
const prReportStop = (now: number): Stop => ({ product: "APP-B", dev: "cy", kind: "message", since: now - 6 * 60_000, tool: "", id: "demo-cy-pr-report", message: CY_PR_REPORT });

// ?demo=decline opens on the decline with no stop in front of it, so the preview can show its confirmation
// (preview feedback on #200039292). Any other search shows the usual demo.
const isDeclineDemo = (search: string) => new URLSearchParams(search).get("demo") === "decline";
// ?demo=answered shows prompts answered in the terminal (#200039302): cy's closed with No or Esc a moment ago,
// fay's got "Yes" while its command still runs, so a press on fay's card is refused as answered at the Mac.
// ?demo=preview opens on ada's PR action alone with ada at the input prompt (preview feedback on #200039563), so the
// preview shows locked → "Open preview" → unlocked. The pushed commit is fixed, so the unlock holds after a reload.
// Since Strike Trio 2.2.0 the PR action is the PR button, pr-ada.command (#200039992); the usual demo keeps the "PR해"
// sentence a project not upgraded yet still sends.
const isPreviewDemo = (search: string) => new URLSearchParams(search).get("demo") === "preview";
const asPrButton = ({ id, product, dev, story, pr, text, createdAt, preview }: NextAction): NextAction => ({ id, product, dev, story, pr, text, createdAt, preview, kind: "command", command: `pr-${dev}.command` });
// ?demo=reply opens on fay's reply alone with fay at the input prompt (#200039301), so the preview shows it open.
const isReplyDemo = (search: string) => new URLSearchParams(search).get("demo") === "reply";
const isAnsweredDemo = (search: string) => new URLSearchParams(search).get("demo") === "answered";
// ?demo=merge opens on cy's approve-and-merge alone, no stop in front of it (#200039657), so the preview shows the
// drain and the done animation on the R1 and the Flip.
const isMergeDemo = (search: string) => new URLSearchParams(search).get("demo") === "merge";
// ?demo=deaf: APP-A's Devs pushed but its PM session has not read it, so nothing waits on the panel (#200039658) —
// the bottom half says the PM session isn't listening, and the note under bo's ready from the phone says so too.
const isDeafDemo = (search: string) => new URLSearchParams(search).get("demo") === "deaf";
// ?demo=accept opens on kit's delivered story alone (#200039656), acceptance not yet opened; its link goes to
// ?demo=accept-ready, which stands for acceptance opened — so the preview shows OPEN ACCEPTANCE → ACCEPT on the R1
// (the link opens in its own tab) and the hold on the Flip. ?demo=accept-mac (#200039690): kit's story is Mac-side —
// no acceptance link, ACCEPT at once, saying to check on the Mac.
// Each has a PM comment from four minutes ago, made after the merge, for REJECT? (#200039728); ?demo=accept-plain is
// accept-ready with none, so REJECT? leaves the comment line out.
const demoOf = (search: string) => new URLSearchParams(search).get("demo");
const ACCEPT_DEMOS: Record<string, Partial<Track>> = {
  accept: { delivered: true, acceptanceUrl: "./?demo=accept-ready" },
  "accept-ready": { delivered: true, acceptanceUrl: "./?demo=accept-ready", acceptanceOpened: true },
  "accept-mac": { delivered: true, macSide: true, check: "Press READY twice: the second press is refused" },
  "accept-plain": { delivered: true, acceptanceUrl: "./?demo=accept-plain", acceptanceOpened: true },
};
const DEMO_COMMENT = { ago: 4 * 60_000, text: "The big tile still jumps to the other Dev when it stops — it should stay on kit." };
const commentOf = (search: string, now: number): Partial<Track> => (demoOf(search) === "accept-plain" ? {} : { comment: { at: now - DEMO_COMMENT.ago, text: DEMO_COMMENT.text } });
// A Mac-side story has no acceptance link (the runner gives none).
const withAcceptDemo = (track: Track, demo: Partial<Track>): Track => {
  const shown = { ...track, ...demo };
  if (shown.macSide) delete shown.acceptanceUrl;
  return shown;
};
const acceptDemoOf = (search: string) => ACCEPT_DEMOS[demoOf(search) ?? ""];
// The header line shows the Mac's status (#200039573), so the demo pretends a Mac is there: on, or with ?demo=lost
// lost 42 seconds ago, so the preview shows the chip counting and the cards dimmed.
const isLostDemo = (search: string) => new URLSearchParams(search).get("demo") === "lost";
const LOST_FOR_MS = 42_000;
const macOf = (search: string, now: number): Pick<MonitorState, "connection" | "lastSignalAt"> =>
  isLostDemo(search) ? { connection: "reconnecting", lastSignalAt: now - LOST_FOR_MS } : { connection: "connected", lastSignalAt: now };

const heldUpdateOf = (search: string): Pick<MonitorState, "updateHeld"> => (demoOf(search) === "held" ? { updateHeld: true } : {});
// ?demo=out-of-date: APP-A's monitor files are older than the runner needs (#200039761).
const outOfDateOf = (search: string): Pick<MonitorState, "filesOutOfDate"> => (demoOf(search) === "out-of-date" ? { filesOutOfDate: ["APP-A"] } : {});

export function createDemoSource(search = ""): MonitorSource {
  // The scene last given and who it went to, so opening acceptance in place can give it again (#200039691).
  let shown: { state: MonitorState; deliver: (state: MonitorState) => void } | null = null;
  const opened = new Set<string>();
  const openedHere = (track: Track): Track => (opened.has(`${track.product}/${track.dev}`) ? { ...track, delivered: true, acceptanceOpened: true } : track);
  return {
    // No Mac behind the demo: a confirmed press answers as if it had opened (#200039291).
    runAction: async () => ({ ok: true }),
    answerPermission: async () => (isAnsweredDemo(search) ? { ok: false, error: "answered-at-mac" } : { ok: true }),
    answerQuestion: async () => (isAnsweredDemo(search) ? { ok: false, error: "answered-at-mac" } : { ok: true }),
    acceptStory: async () => ({ ok: true }),
    rejectStory: async () => ({ ok: true }),
    // A Mac key (#200039686): the demo has no Mac, so a tap answers as if it had brought the app forward.
    bringForward: async () => ({ ok: true }),
    // The demo has no acceptance of its own (#200039691): OPEN ACCEPTANCE marks it opened on the scene, as if acceptance
    // had been opened — Delivered too, so ACCEPT can be tried — and the scene stays.
    openAcceptance(product, dev) {
      if (!shown) return;
      opened.add(`${product}/${dev}`);
      shown.deliver(shown.state);
    },
    subscribe(deliver) {
      const now = Date.now();
      // Every state the demo gives says it is demo data (#200039691).
      const listener = (state: MonitorState) => {
        shown = { state, deliver: listener };
        deliver({ ...macOf(search, now), ...state, tracks: state.tracks.map(openedHere), macKeys: [...MAC_KEYS], demo: true });
      };
      // gus's review was submitted a moment ago; the Mac holds the sentence until gus is at the prompt (#200039292).
      const held = [{ product: "APP-C", dev: "gus", say: "PR 리뷰 읽고 반영해줘", since: now - 30_000, action: "gus-demo-decline" }];
      const nextActions = demoNextActions(now);
      const tracks = demoTracks(now);
      // The one scene that changes after it opens (#200039572): it plays until the page lets it go.
      let letGo = () => {};
      if (demoOf(search) === "changes") letGo = playChanges(tracks, now, listener);
      else if (isPreviewDemo(search)) listener({ tracks, nextActions: nextActions.filter((a) => a.id === "ada-demo").map(asPrButton), stops: [], atPrompt: [{ product: "APP-A", dev: "ada" }], held });
      else if (isReplyDemo(search)) listener({ tracks: firstOn("APP-C", tracks), nextActions: nextActions.filter((a) => a.id === "fay-demo"), stops: [], atPrompt: [{ product: "APP-C", dev: "fay" }], held });
      else if (acceptDemoOf(search)) {
        const kit = (track: Track) => (track.dev === "kit" ? withAcceptDemo(track, { ...acceptDemoOf(search), ...commentOf(search, now) }) : track);
        listener({ tracks: firstOn("APP-C", tracks).map(kit), nextActions: [], stops: [] });
      } else if (demoOf(search) === "accept-report") listener({ tracks: reportTracks(tracks), nextActions: [], stops: [reportStop(now)] });
      else if (demoOf(search) === "asked") listener({ tracks: firstOn("APP-A", tracks), nextActions: [], stops: [askedStop(now)] });
      else if (demoOf(search) === "asked-answered")
        listener({ tracks: firstOn("APP-A", tracks), nextActions: [answerForAda(now)], stops: [answeredAskStop(now)], atPrompt: [{ product: "APP-A", dev: "ada" }] });
      else if (demoOf(search) === "road") listener({ tracks: roadTracks(tracks, now), nextActions: [], stops: [] });
      else if (demoOf(search) === "starting") listener({ tracks: startingTracks(tracks, now), nextActions: [], stops: [] });
      else if (demoOf(search) === "ready-stopped") listener({ tracks: readyStoppedTracks(tracks), nextActions: [], stops: [] });
      else if (demoOf(search) === "merge-report") listener({ tracks: firstOn("APP-B", tracks), nextActions: nextActions.filter((a) => a.id === "cy-demo"), stops: [prReportStop(now)] });
      else if (isMergeDemo(search)) listener({ tracks: firstOn("APP-B", tracks), nextActions: nextActions.filter((a) => a.id === "cy-demo"), stops: [], held });
      else if (isDeclineDemo(search)) listener({ tracks: firstOn("APP-B", tracks), nextActions: nextActions.filter((a) => a.id === "dex-demo"), stops: [], held });
      else if (isDeafDemo(search))
        listener({ tracks, nextActions: [], stops: [], notListening: [{ product: "APP-A", since: now - 2 * 60_000 }], lastRun: { product: "APP-A", dev: "bo", command: "ready-bo.command", at: now - 30_000 } });
      else if (isAnsweredDemo(search))
        listener({ tracks, nextActions, stops: demoStops(now).filter((s) => s.dev !== "cy"), answeredAtMac: [{ product: "APP-B", dev: "cy", at: now - 10_000, id: "demo-cy-answered" }], held });
      // ada pushed two minutes ago and APP-A's PM session has not read it (#200039420). ?demo=held: the same scene with
      // a new version held until no Dev is stopped (#200039848), so the preview shows the header's arrow; ?demo=out-of-date:
      // APP-A's monitor files out of date (#200039761), so it shows the OUT OF DATE chip.
      else listener({ tracks, nextActions, stops: demoStops(now), held, notListening: [{ product: "APP-A", since: now - 2 * 60_000 }], ...heldUpdateOf(search), ...outOfDateOf(search) });
      return () => {
        letGo();
        shown = null;
      };
    },
  };
}
