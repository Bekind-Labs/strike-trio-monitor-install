// The runner's LaunchAgent (#200039314): launchd starts the runner at login (RunAtLoad) and again whenever
// it exits (KeepAlive) — which is also how an update restarts it on the new build (updater.ts).
// runner/install.command writes it to ~/Library/LaunchAgents/<label>.plist:
//   node runner/launch-agent.ts <label> <runner dir> <config dir> <log file>   → prints the plist
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

export type LaunchAgent = {
  label: string;
  node: string;
  runnerDir: string;
  configDir: string;
  logFile: string;
  adb?: string; // a stand-in adb, so a Dev's trial runner never touches the real phone
};

const escapeXml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c] as string);

const string = (value: string) => `<string>${escapeXml(value)}</string>`;
const entry = (key: string, value: string) => `<key>${escapeXml(key)}</key>\n      ${string(value)}`;

// launchd starts agents with PATH=/usr/bin:/bin:/usr/sbin:/sbin — no Homebrew, so no node or npm for updates.
function searchPath(node: string): string {
  const dirs = [dirname(node), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"];
  return [...new Set(dirs)].join(":");
}

export function launchAgentPlist({ label, node, runnerDir, configDir, logFile, adb }: LaunchAgent): string {
  const env = [
    entry("STRIKE_TRIO_MONITOR_MANAGED", "1"),
    entry("STRIKE_TRIO_MONITOR_CONFIG_DIR", configDir),
    entry("PATH", searchPath(node)),
    ...(adb ? [entry("STRIKE_TRIO_MONITOR_ADB", adb)] : []),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  ${string(label)}
  <key>ProgramArguments</key>
  <array>
    ${string(node)}
    ${string(`${runnerDir}/runner/main.ts`)}
  </array>
  <key>WorkingDirectory</key>
  ${string(runnerDir)}
  <key>EnvironmentVariables</key>
  <dict>
      ${env.join("\n      ")}
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  ${string(logFile)}
  <key>StandardErrorPath</key>
  ${string(logFile)}
</dict>
</plist>
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [label, runnerDir, configDir, logFile] = process.argv.slice(2);
  if (!label || !runnerDir || !configDir || !logFile) {
    console.error("usage: node runner/launch-agent.ts <label> <runner dir> <config dir> <log file>");
    process.exit(2);
  }
  const adb = process.env.STRIKE_TRIO_MONITOR_ADB;
  process.stdout.write(launchAgentPlist({ label, node: process.execPath, runnerDir, configDir, logFile, ...(adb ? { adb } : {}) }));
}
