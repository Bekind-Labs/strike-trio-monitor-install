#!/bin/bash
# Strike Trio Monitor — the one install file (#200039755). Published at the root of the public install package
# (Bekind-Labs/strike-trio-monitor-install) by publish-install.command, and run on the PM's Mac as
#
#   curl -fsSL https://raw.githubusercontent.com/Bekind-Labs/strike-trio-monitor-install/main/install.sh | bash -s -- <project folder>
#
# In order, each only when missing or not yet set — so a second run changes nothing and says so:
#   1. Homebrew — if missing, one line on how to install it and stop before changing anything (it asks for the Mac's
#      password, so the PM installs it)
#   2. Node 24+, adb, tmux — installed with Homebrew
#   3. the runner's clone of the public package in ~/Developer/strike-trio-monitor-runner, on its main
#   4. Terminal asks before closing a Dev window (runner/terminal-close-ask.ts — the skill's "닫기 전 확인" step)
#   5. runner/install.command with this package as the source and main as the branch — it builds, registers the
#      LaunchAgent, opens the setup page and puts the project on the panel. Its updater then follows the package's
#      main, which moves only when Heewon publishes. Already installed and current: only the project is registered.
#
# The whole script is one function called on the last line with stdin closed: bash reads it from curl's pipe, and
# an installer that reads stdin (brew) would otherwise swallow the rest of the script.
set -euo pipefail

main() {
  local remote="${STRIKE_TRIO_MONITOR_INSTALL_REMOTE:-https://github.com/Bekind-Labs/strike-trio-monitor-install.git}"
  local runner_dir="${STRIKE_TRIO_MONITOR_RUNNER_DIR:-$HOME/Developer/strike-trio-monitor-runner}"
  local config_dir="${STRIKE_TRIO_MONITOR_CONFIG_DIR:-$HOME/.config/strike-trio-monitor}"
  local label="${STRIKE_TRIO_MONITOR_LABEL:-com.bekindlabs.strike-trio-monitor.runner}"
  local changed=0 install=0 project=""

  # 1. Homebrew — before anything else changes.
  local brew=""
  brew="$(command -v brew || true)"
  if [ -z "$brew" ]; then
    for candidate in ${STRIKE_TRIO_BREW_CANDIDATES:-/opt/homebrew/bin/brew /usr/local/bin/brew}; do
      [ -x "$candidate" ] && { brew="$candidate"; break; }
    done
  fi
  if [ -z "$brew" ]; then
    echo '❌ Homebrew is needed first — install it (it asks for this Mac'"'"'s password), then run this again: /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"'
    exit 1
  fi
  eval "$("$brew" shellenv)"

  if [ -n "${1:-}" ]; then
    [ -d "$1" ] || { echo "❌ No folder at $1 — give the project folder: … | bash -s -- <project folder>"; exit 1; }
    project="$(cd "$1" && pwd)"
  fi

  # 2. Node 24+, adb, tmux.
  if ! node_ok; then
    if "$brew" list --formula node >/dev/null 2>&1; then
      echo "→ Upgrading Node.js (24 or newer is needed)"
      "$brew" upgrade node
    else
      echo "→ Installing Node.js"
      "$brew" install node
    fi
    hash -r
    node_ok || { echo "❌ Node.js 24 or newer is still not the one on PATH ($(command -v node || echo none)) — fix PATH and run this again."; exit 1; }
    changed=1
  fi
  if ! command -v adb >/dev/null; then
    echo "→ Installing adb (android-platform-tools)"
    "$brew" install android-platform-tools
    changed=1
  fi
  if ! command -v tmux >/dev/null; then
    echo "→ Installing tmux"
    "$brew" install tmux
    changed=1
  fi
  hash -r

  # 3. The runner's clone, on the package's main.
  local foreign=""
  if [ -d "$runner_dir/.git" ]; then
    local origin
    origin="$(git -C "$runner_dir" remote get-url origin 2>/dev/null || true)"
    if [ "$origin" != "$remote" ]; then
      foreign="$origin"
      echo "ℹ️ The runner in $runner_dir follows $origin — left as it is."
    else
      git -C "$runner_dir" fetch --quiet origin main
      if [ "$(git -C "$runner_dir" rev-parse FETCH_HEAD)" != "$(git -C "$runner_dir" rev-parse HEAD)" ]; then
        echo "→ Updating the runner in $runner_dir"
        git -C "$runner_dir" checkout --quiet --detach FETCH_HEAD
        install=1
      fi
      launchctl print "gui/$(id -u)/$label" >/dev/null 2>&1 || install=1
    fi
  elif [ -e "$runner_dir" ]; then
    echo "❌ $runner_dir exists but is not the runner's clone — move it away and run this again."
    exit 1
  else
    echo "→ Getting the runner into $runner_dir"
    mkdir -p "$(dirname "$runner_dir")"
    git clone --quiet --branch main "$remote" "$runner_dir"
    install=1
  fi

  # 4. Terminal asks before closing a Dev window.
  local terminal_line
  if [ -f "$runner_dir/runner/terminal-close-ask.ts" ]; then
    terminal_line="$(node "$runner_dir/runner/terminal-close-ask.ts")"
  else
    terminal_line='⚠️ Set it by hand: Terminal → Settings → Profiles → Shell → Ask before closing, and remove tmux from the list.'
  fi
  echo "$terminal_line"
  case "$terminal_line" in "✅ Terminal already"*) ;; *) changed=1 ;; esac

  # 5. The runner itself, or only the project when it is already installed and current.
  if [ "$install" = 1 ]; then
    STRIKE_TRIO_MONITOR_SOURCE="$remote" STRIKE_TRIO_MONITOR_BRANCH=main STRIKE_TRIO_MONITOR_PROJECT="$project" \
      STRIKE_TRIO_MONITOR_RUNNER_DIR="$runner_dir" STRIKE_TRIO_MONITOR_CONFIG_DIR="$config_dir" \
      bash "$runner_dir/runner/install.command"
    return
  fi
  if [ -n "$project" ]; then
    local project_line
    project_line="$(STRIKE_TRIO_MONITOR_SOURCE="$remote" node "$runner_dir/runner/register-project.ts" "$config_dir" "$project")"
    echo "$project_line"
    case "$project_line" in *"was already on the panel"*) ;; *) changed=1 ;; esac
  fi
  [ -n "$foreign" ] && return
  if [ "$changed" = 0 ]; then
    echo "✅ Nothing to do — Node, adb, tmux, the Terminal setting and the runner are already in place."
  else
    echo "✅ Done — the runner was already installed and current."
  fi
}

node_ok() {
  command -v node >/dev/null && node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 24 ? 0 : 1)' 2>/dev/null
}

main "$@" </dev/null
