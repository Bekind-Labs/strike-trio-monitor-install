// What the bottom half says about a merged story (#200039654): it waits for my Accept in the PM session, and once
// acceptance serves the merge, the runner's link opens it. Accept itself stays words in the PM session.
import type { MouseEvent } from "react";
import type { Stop, Track } from "../monitor/types";
import { ACCEPTANCE_DEPLOY, ACCEPTANCE_NOT_CONFIRMED, ACCEPTANCE_READY, STAGE_ACCEPTED, STAGE_MERGED } from "../monitor/wire";

// product and dev say whose story it is, as on a stop or a next action (devOf), so a tap on that Dev's card can pick it.
// state (#200039656): waiting — Accept is said in the PM session, or acceptance is to be opened first; ready — Tracker
// Boot says Delivered and acceptance was opened for this merge, so the panel offers ACCEPT; accepted — the PM session
// has only to finish it (the panel's Accept is recorded; the PM session marks it Accepted).
export type AcceptState = "waiting" | "ready" | "accepted";
// deploying: acceptance still serves the build before the merge. macSide (#200039690): the story is checked on the
// Mac — no acceptance to open, and ACCEPT once Tracker Boot says Delivered; check: what to check there, when given.
// report (#200039700): the report of a report-only Chore — a spike — accepted by the message stop's id.
// comment (#200039728): the PM's comment made after the merge, which REJECT? shows.
export type AcceptWait = { product: string; dev: string; story: number; title: string; text: string; url?: string; state: AcceptState; deploying: boolean; macSide?: true; check?: string; report?: WaitReport; comment?: { at: number; text: string } };
export type WaitReport = { id: string; message: string };

// "Merged" stays on the card of a project with no acceptance address; the acceptance stages stand in for it otherwise.
// An accepted one (#200039656) stays until the track moves on: done in Tracker Boot (#200039715).
const WAITING_STAGES = [STAGE_MERGED, ACCEPTANCE_DEPLOY, ACCEPTANCE_READY, ACCEPTANCE_NOT_CONFIRMED, STAGE_ACCEPTED];

function textOf(stage: string, who: string, state: AcceptState, macSide: boolean): string {
  if (state === "accepted") return `Accepted ${who} — done in Tracker Boot`;
  if (macSide) return `${who} waits for your Accept — check it on the Mac`;
  if (stage === ACCEPTANCE_DEPLOY) return `${who} is merged — acceptance is still deploying`;
  if (stage === ACCEPTANCE_NOT_CONFIRMED) return `${who} waits for your Accept — acceptance not confirmed`;
  return `${who} waits for your Accept in the PM session`;
}

// Once accepted, the track's current story is cleared: the card goes Idle and the line goes away.
// Only a Delivered story with an acceptance link offers ACCEPT (#200039656), once that link was opened.
// A Mac-side story (#200039690) has no acceptance to open: Delivered is enough, even while acceptance deploys.
function stateOf({ accepted, delivered, acceptanceOpened, macSide }: Track, url: string | undefined): AcceptState {
  if (accepted) return "accepted";
  if (macSide) return delivered ? "ready" : "waiting";
  return url && delivered && acceptanceOpened ? "ready" : "waiting";
}

// What can be done first comes first (#200039656): ready to accept, then acceptance to open, then the rest.
const rankOf = (wait: AcceptWait) => (wait.state === "ready" ? 0 : wait.url ? 1 : 2);

export function acceptWaitsOf(tracks: Track[]): AcceptWait[] {
  return waitsOf(tracks).sort((a, b) => rankOf(a) - rankOf(b));
}

function waitsOf(tracks: Track[]): AcceptWait[] {
  return tracks.flatMap((track) => {
    const { product, dev, stage, story, acceptanceUrl, macSide = false, check, comment } = track;
    if (story === null || !WAITING_STAGES.includes(stage)) return [];
    // No link while acceptance still serves the build before the merge, nor once accepted.
    const state = stateOf(track, stage === ACCEPTANCE_DEPLOY ? undefined : acceptanceUrl);
    const url = stage === ACCEPTANCE_DEPLOY || state === "accepted" ? undefined : acceptanceUrl;
    const text = textOf(stage, `${dev} · #${story.number}`, state, macSide);
    return [{ product, dev, story: story.number, title: story.title, state, deploying: stage === ACCEPTANCE_DEPLOY, text, ...(url ? { url } : {}), ...(macSide ? { macSide } : {}), ...(macSide && check ? { check } : {}), ...(comment ? { comment } : {}) }];
  });
}

// A message stop that is the report of the Dev's current Chore (#200039700): ready to accept by draining it, as a merged
// story is, until the runner says its Accept was recorded. null for any other stop.
export function reportWaitOf(stop: Stop): AcceptWait | null {
  const { product, dev, report, id, message } = stop;
  if (stop.kind !== "message" || !report || !id) return null;
  const state: AcceptState = report.accepted ? "accepted" : "ready";
  const who = `${dev} · #${report.story}`;
  return { product, dev, story: report.story, title: report.title, state, deploying: false, text: state === "accepted" ? `Accepted ${who} — done in Tracker Boot` : `${who} waits for your Accept`, report: { id, message: message ?? "" } };
}

// Opens a Dev's acceptance in place (#200039691) — the demo's own acceptance step; absent: the link is followed.
export type OpenHere = (who: { product: string; dev: string }) => void;
// The click on an acceptance link: kept on the page and opened in place when it can be, else left to the browser.
export const openHereOn = (wait: AcceptWait, openHere: OpenHere | undefined) =>
  openHere &&
  ((event: MouseEvent) => {
    event.preventDefault();
    openHere(wait);
  });
