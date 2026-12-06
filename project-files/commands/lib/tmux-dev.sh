# ready가 Dev 세션을 tmux 안에서 띄운다 (#200039338, 스파이크 #200039286).
# 폰에서 문장을 보내려면 실행기가 `tmux send-keys`로 Dev 세션에 입력해야 해서, 세션이 tmux 안에 있어야 한다.
# ready-*.command가 source한다:
#   tmux_dev_setup <repo_dir> <dev> <worktree>
#   tmux_dev_close_old || exit 1     # 박제 뒤, reset 전에 — 옛 세션이 리셋된 폴더에서 일하지 않게
#   tmux_dev_launch claude "dev-<dev> 시작"   # 맨 끝에 — exec로 이 창을 세션에 붙인다
#
# 스파이크의 함정 셋:
#   1. ready가 중간에 cd하므로 설정 파일은 절대 경로로 준다(상대 경로는 경고 없이 무시됐다).
#   2. -d(분리)로 만들고 나중에 붙이지 않는다 — destroy-unattached on이라 즉시 사라진다. 붙은 채로 만든다.
#   3. tmux는 세션 이름을 접두어로도 맞춘다(-t prodA-lum이 다른 세션에 닿는다). 항상 -t =<세션>: 로 정확히 지정한다.
#
# 시험용 환경 변수: STRIKE_TMUX_BIN(빈 값이면 tmux 없음으로), STRIKE_TMUX_SOCKET, STRIKE_SESSION_LOG_DIR.

TMUX_DEV_CONF="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/tmux-dev.conf"

tmux_dev_setup() {
  TMUX_DEV_DEV="$2"
  TMUX_DEV_WORKTREE="$3"
  TMUX_DEV_SESSION="$(basename "$1" | tr '.:' '__')-$2"
  TMUX_DEV_SOCKET="${STRIKE_TMUX_SOCKET:-strike-trio}"
  # Finder에서 연 Terminal의 PATH에 brew가 없을 수 있어 흔한 설치 위치도 본다.
  TMUX_DEV_BIN="${STRIKE_TMUX_BIN-$(command -v tmux || { [ -x /opt/homebrew/bin/tmux ] && echo /opt/homebrew/bin/tmux; } || { [ -x /usr/local/bin/tmux ] && echo /usr/local/bin/tmux; })}"
}

_tmux_dev() { "$TMUX_DEV_BIN" -L "$TMUX_DEV_SOCKET" -f "$TMUX_DEV_CONF" "$@"; }

# 같은 Dev의 옛 세션이 있으면 묻지 않고 화면을 저장한 뒤 닫는다. 다른 워크트리의 세션이면 1을 돌려준다.
tmux_dev_close_old() {
  [ -n "$TMUX_DEV_BIN" ] || return 0
  _tmux_dev has-session -t "=$TMUX_DEV_SESSION:" 2>/dev/null || return 0

  local owner
  owner="$(_tmux_dev show-options -qv -t "=$TMUX_DEV_SESSION:" @worktree)"
  if [ "$owner" != "$TMUX_DEV_WORKTREE" ]; then
    echo "❌ tmux 세션 '$TMUX_DEV_SESSION'은 다른 폴더(${owner:-알 수 없음})의 것입니다 — ready를 중단합니다." >&2
    echo "   그 세션이 필요 없으면 닫고 다시 실행하세요: $TMUX_DEV_BIN -L $TMUX_DEV_SOCKET kill-session -t '=$TMUX_DEV_SESSION:'" >&2
    return 1
  fi

  # ~/.strike-trio/가 아니다 — 그 폴더는 비밀값을 담고 deny 목록이 Claude 세션의 읽기를 막는다.
  local log="${STRIKE_SESSION_LOG_DIR:-$HOME/Library/Logs/strike-trio/sessions}/$TMUX_DEV_SESSION-$(date +%Y%m%d-%H%M%S).log"
  mkdir -p "$(dirname "$log")" && _tmux_dev capture-pane -p -S - -t "=$TMUX_DEV_SESSION:" > "$log"
  _tmux_dev kill-session -t "=$TMUX_DEV_SESSION:"
  echo "ℹ️ 열려 있던 $TMUX_DEV_DEV 세션을 닫고 새로 시작합니다. (이전 화면: $log)"
}

# Claude Code의 설문을 끄는 플래그(#200039687). settings.local.json의 env만으로는 설문이 열렸으므로
# claude가 시작될 때의 프로세스 환경에도 둔다. tmux 서버가 이미 떠 있으면 새 세션은 이 창이 아니라
# 서버의 환경을 받으므로 new-session -e로 넘긴다.
TMUX_DEV_ENV="CLAUDE_CODE_DISABLE_FEEDBACK_SURVEY=1"

# 이 창을 Dev 세션으로 바꾼다(exec). tmux가 없으면 지금까지처럼 바로 실행한다.
tmux_dev_launch() {
  export "$TMUX_DEV_ENV"
  if [ -z "$TMUX_DEV_BIN" ]; then
    echo "ℹ️ tmux가 없어 지금까지처럼 띄웁니다 — 폰에서 문장 보내기는 쓸 수 없습니다. (brew install tmux)"
    exec "$@"
  fi
  if [ -n "$TMUX" ]; then
    echo "❌ tmux 안에서는 ready를 실행하지 마세요 — Finder에서 더블클릭해 새 Terminal 창으로 열어 주세요." >&2
    exit 1
  fi
  exec "$TMUX_DEV_BIN" -L "$TMUX_DEV_SOCKET" -f "$TMUX_DEV_CONF" \
    new-session -s "$TMUX_DEV_SESSION" -c "$TMUX_DEV_WORKTREE" -e "$TMUX_DEV_ENV" "$@" \; set-option @worktree "$TMUX_DEV_WORKTREE"
}
