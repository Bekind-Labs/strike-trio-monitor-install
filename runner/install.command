#!/bin/bash
# Installs the Strike Trio Monitor runner on this Mac and starts it (#200039282). Double-click in Finder.
# Running it again reinstalls it — also the fix after changing Node versions.
#
# The runner lives in its own clone, outside the project repo and the Dev worktrees, so the resets that
# approve-and-merge and ready do there never touch it. Settings and the pairing key live outside the clone.
#
# From #200039314 the runner is a LaunchAgent: it starts at login, launchd starts it again whenever it exits,
# it keeps the Mac awake while it runs, and it follows the branch set in config.json ("main" unless set),
# rebuilding and restarting on each new commit. No Terminal window has to stay open.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
RUNNER_DIR="${STRIKE_TRIO_MONITOR_RUNNER_DIR:-$HOME/Developer/strike-trio-monitor-runner}"
CONFIG_DIR="${STRIKE_TRIO_MONITOR_CONFIG_DIR:-$HOME/.config/strike-trio-monitor}"
# The overrides below exist so a Dev can try the runner in a throwaway folder, on another port and with a
# stand-in adb (STRIKE_TRIO_MONITOR_ADB), next to the real install.
LABEL="${STRIKE_TRIO_MONITOR_LABEL:-com.bekindlabs.strike-trio-monitor.runner}"
SOURCE="${STRIKE_TRIO_MONITOR_SOURCE:-$(git -C "$REPO_DIR" remote get-url origin)}"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG_FILE="$HOME/Library/Logs/$LABEL.log"

command -v node >/dev/null || { echo "❌ Node.js is not installed. Install it (brew install node) and run this again."; exit 1; }
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 24 ? 0 : 1)' \
  || { echo "❌ Node.js 24 or newer is needed (found $(node --version))."; exit 1; }

# The one exception: install.sh (#200039755) clones the public package straight into the runner folder and runs
# this from there, giving STRIKE_TRIO_MONITOR_SOURCE — then this folder is the runner's own clone, not a project.
case "$RUNNER_DIR" in
  "$REPO_DIR") [ -n "${STRIKE_TRIO_MONITOR_SOURCE:-}" ] || { echo "❌ The runner must not live inside the project repo ($REPO_DIR)."; exit 1; } ;;
  "$REPO_DIR"/*) echo "❌ The runner must not live inside the project repo ($REPO_DIR)."; exit 1 ;;
esac

# The branch to follow: STRIKE_TRIO_MONITOR_BRANCH if given (and saved, so the runner keeps following it),
# otherwise what config.json says, otherwise main.
mkdir -p "$CONFIG_DIR"
config() { node --input-type=module -e "$1" "$REPO_DIR/runner/config.ts" "$CONFIG_DIR" "${2:-}"; }
if [ -n "${STRIKE_TRIO_MONITOR_BRANCH:-}" ]; then
  config 'const { saveBranch } = await import(process.argv[1]); process.exit(saveBranch(process.argv[2], process.argv[3]) ? 0 : 1)' \
    "$STRIKE_TRIO_MONITOR_BRANCH" || { echo "❌ Not a branch name: $STRIKE_TRIO_MONITOR_BRANCH"; exit 1; }
fi
BRANCH="$(config 'const { loadConfig } = await import(process.argv[1]); console.log(loadConfig(process.argv[2]).branch)')"
PORT="$(config 'const { loadConfig } = await import(process.argv[1]); console.log(loadConfig(process.argv[2]).port)')"

# The project to put on the panel (#200039754): STRIKE_TRIO_MONITOR_PROJECT=<project folder>, read from its
# strike-trio.json or CLAUDE.md. A folder that is not a Strike Trio project is reported and the install goes on.
# The line is shown again at the end, below the build output.
PROJECT_LINE=""
if [ -n "${STRIKE_TRIO_MONITOR_PROJECT:-}" ]; then
  PROJECT_LINE="$(node "$REPO_DIR/runner/register-project.ts" "$CONFIG_DIR" "$STRIKE_TRIO_MONITOR_PROJECT")" \
    || PROJECT_LINE="⚠️ Could not add $STRIKE_TRIO_MONITOR_PROJECT to the panel — the runner is installed anyway."
  echo "$PROJECT_LINE"
fi

if [ -d "$RUNNER_DIR/.git" ]; then
  echo "→ Updating the runner in $RUNNER_DIR to $BRANCH"
  git -C "$RUNNER_DIR" fetch --quiet origin "$BRANCH"
  git -C "$RUNNER_DIR" checkout --quiet --detach FETCH_HEAD
else
  echo "→ Installing the runner in $RUNNER_DIR ($BRANCH)"
  mkdir -p "$(dirname "$RUNNER_DIR")"
  git clone --quiet --branch "$BRANCH" "$SOURCE" "$RUNNER_DIR"
fi

cd "$RUNNER_DIR"
echo "→ Installing packages and building the phone app"
npm ci --no-audit --no-fund --loglevel=error
# The runner's updater runs npm ci again only when the lockfile differs from this one.
shasum -a 256 package-lock.json | cut -d' ' -f1 | tr -d '\n' > node_modules/.strike-trio-lock-hash
VITE_MONITOR_SOURCE=runner npm run --silent build

# One runner at a time: stop this LaunchAgent and any runner started by hand from this clone
# (install.command before #200039314 ran it in a Terminal window).
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
pkill -f "node $RUNNER_DIR/runner/main.ts" 2>/dev/null && sleep 1 || true

echo "→ Registering the runner to start at login ($PLIST)"
mkdir -p "$(dirname "$PLIST")" "$(dirname "$LOG_FILE")"
node "$RUNNER_DIR/runner/launch-agent.ts" "$LABEL" "$RUNNER_DIR" "$CONFIG_DIR" "$LOG_FILE" > "$PLIST"
launchctl bootstrap "gui/$(id -u)" "$PLIST"

SETUP_URL="http://localhost:$PORT/setup"
for _ in $(seq 1 30); do
  if curl -fs -o /dev/null "$SETUP_URL"; then
    echo "✅ The runner is running and starts by itself at login. You can close this window."
    echo "   Setup: $SETUP_URL   Log: $LOG_FILE"
    [ -z "$PROJECT_LINE" ] || echo "$PROJECT_LINE"
    open "$SETUP_URL"
    exit 0
  fi
  sleep 1
done
echo "❌ The runner did not answer at $SETUP_URL within 30 seconds. Last lines of $LOG_FILE:"
tail -n 20 "$LOG_FILE" 2>/dev/null || true
[ -z "$PROJECT_LINE" ] || echo "$PROJECT_LINE"
exit 1
