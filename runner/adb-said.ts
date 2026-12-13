// What adb answered to a call that did not work, for the setup page: its last line, from stderr first, then stdout.
import type { AdbResult } from "./adb-watch.ts";

const lastLine = (text: string) => text.trim().split("\n").at(-1)?.trim() ?? "";

export const adbSaid = ({ stdout, stderr }: Pick<AdbResult, "stdout" | "stderr">) => lastLine(stderr) || lastLine(stdout) || "no answer";
