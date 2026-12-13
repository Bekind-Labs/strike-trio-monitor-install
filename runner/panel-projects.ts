// TAKE OFF and PUT ON on the setup page (#200040235), on the runner's side: the "Not on the panel" list, PUT ON for a
// project named from the runner's own lists only — never a folder the page sends — and what a project has in progress,
// which the page asks about once before taking it off.
import { basename } from "node:path";
import type { MonitorState } from "../src/monitor/types.ts";
import { addProject, loadOffProjects, loadProjects, putOn } from "./config.ts";
import { findProjectFolders, type FoundProject } from "./found-projects.ts";

// canPutOn: a project taken off, or a found folder that is panel-ready; an older one is listed without PUT ON.
export type NotOnPanel = { product: string; folder: string; canPutOn: boolean };

const foundIn = (dir: string, root: string): FoundProject[] =>
  findProjectFolders(root, [...loadProjects(dir), ...loadOffProjects(dir)].map((project) => project.repo));

// The projects taken off, then the Strike Trio project folders the panel does not know.
export function notOnPanelOf(dir: string, root: string): NotOnPanel[] {
  const off = loadOffProjects(dir).map(({ product, repo }) => ({ product, folder: basename(repo), canPutOn: true }));
  const found = foundIn(dir, root).map(({ product, folder, ready }) => ({ product, folder, canPutOn: ready }));
  return [...off, ...found];
}

// A project taken off comes back as it was; a panel-ready folder found is registered as the installer would. false for
// anything else, and for a name two found folders share.
export function putOnFromList(dir: string, root: string, product: string): boolean {
  if (loadOffProjects(dir).some((project) => project.product === product)) return putOn(dir, product);
  const matches = foundIn(dir, root).filter((project) => project.product === product);
  if (matches.length !== 1 || !matches[0].ready) return false;
  const { repo, devs } = matches[0];
  return addProject(dir, { product, repo, devs }).result === "added";
}

// What the PM would lose sight of by taking the project off: each Dev with a story open, each Dev stopped, a next action.
export function inProgressOf({ tracks, stops = [], nextActions = [] }: MonitorState, product: string): string[] {
  const open = tracks.filter((track) => track.product === product && track.story && !track.accepted).map((track) => `${track.dev} is on #${track.story?.number}`);
  const stopped = stops.filter((stop) => stop.product === product).map((stop) => `${stop.dev} is stopped`);
  const waiting = nextActions.some((action) => action.product === product) ? ["a next action is waiting"] : [];
  return [...open, ...stopped, ...waiting];
}
