// Keeps the Mac from idle-sleeping while the runner runs (#200039314) — spike #200039281 found that Mac
// sleep drops the phone's connection. `caffeinate -i` blocks idle system sleep only: the display may still
// turn off. `-w <pid>` ends the assertion by itself if the runner dies without calling stop().
import { spawn as nodeSpawn } from "node:child_process";
import type { EventEmitter } from "node:events";

type Child = Pick<EventEmitter, "on"> & { kill(): boolean };
export type Spawn = (command: string, args: string[]) => Child;

const realSpawn: Spawn = (command, args) => nodeSpawn(command, args, { stdio: "ignore" });

export function keepAwake(pid: number, spawn: Spawn = realSpawn): () => void {
  const child = spawn("/usr/bin/caffeinate", ["-i", "-w", String(pid)]);
  child.on("error", (error: Error) => console.error(`⚠️ Could not keep the Mac awake: ${error.message}`));
  return () => void child.kill();
}
