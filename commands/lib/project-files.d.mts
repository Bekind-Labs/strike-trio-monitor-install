// Types for project-files.mjs (#200039757).
export type ProjectFile = { path: string; to: string; executable: boolean };
export type ProjectManifest = { version: 1; monitor: string; minSkillVersion: string; files: ProjectFile[] };
export const PROJECT_FILES: string[];
export const PACKAGE_DIR: string;
export const MANIFEST: string;
export const MIN_SKILL_VERSION: string;
export function projectManifest(commit: string, modeOf: (file: string) => string | null): ProjectManifest;
