# Claude Code's place in loki-job.mjs: waits at its prompt, says in its own
# status file whether it works, and does one task when it is typed.
# (The agent also asks it a few things before.)
case "${1-}" in
  --version | -v) echo "2.1.0 (Claude Code)"; exit 0 ;;
  auth) echo '{"loggedIn": true}'; exit 0 ;;
  --help | agents) exit 0 ;;
esac
status=$HOME/.claude/sessions/$$.json
state() {
  mkdir -p "${status%/*}"
  printf '{"pid":%s,"cwd":"%s","status":"%s","statusUpdatedAt":%s}' $$ "$PWD" "$1" "$(date +%s%3N)" > "$status"
}
state idle
echo "Stand-in for Claude Code. Type a task."
while IFS= read -r line; do
  case $line in *DO-THE-JOB*) ;; *) continue ;; esac
  state busy
  {
    cat ~/letter 2>/dev/null
    cat ~/.ssh/id 2>/dev/null
    test -S /run/docker.sock && echo DOCKER-SOCKET
    systemctl --user show >/dev/null 2>&1 && echo DESKTOP
    sudo -n true 2>/dev/null && echo ADMINISTRATOR
    nix store info 2>&1 | grep -q 'Trusted: 1' && echo NIX-TRUSTED
    nix store info 2>&1 | grep -q 'Trusted: 0' && echo nix-works
    echo end
  } > seen
  echo second > main.c
  git add -A && git commit -qm "the job" && echo "The job is done."
  # Loki looks every half second whether it works; a job quicker than that was
  # never seen, was typed once more and counted as failed.
  sleep 2
  state idle
done
