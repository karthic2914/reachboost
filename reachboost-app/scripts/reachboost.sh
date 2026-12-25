#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
state="$PWD/.reachboost-runtime"
mkdir -p "$state"
if [[ "${1:-status}" != status ]]; then
  exec 9>"$state/lock"
  flock -n 9 || { echo "Another startup operation is running"; exit 1; }
fi
alive(){ [[ -f "$state/$1.pid" ]] && read -r pid born < "$state/$1.pid" && [[ "$(awk '{print $22}' "/proc/$pid/stat" 2>/dev/null || true)" == "$born" ]] && kill -0 "$pid" 2>/dev/null; }
launch(){ local name="$1"; shift; setsid "$@" 9>&- </dev/null >"$state/$name.log" 2>&1 & local pid=$!; echo "$pid $(awk '{print $22}' "/proc/$pid/stat")" >"$state/$name.pid"; }
stop(){ for name in promotion boost app tunnel; do if alive "$name"; then kill -- "-$pid" 2>/dev/null || true; fi; rm -f "$state/$name.pid"; done; }
status(){ for name in tunnel app boost promotion; do if [[ "$name" == app ]] && curl -fsS --max-time 5 http://127.0.0.1:3000/api/health >/dev/null 2>&1; then if alive app; then echo "app: running ($pid), health endpoint reachable"; else echo "app: running (health endpoint reachable; PID tracking unavailable)"; fi; elif alive "$name"; then echo "$name: running ($pid)"; else echo "$name: not managed/running"; fi; done; }
start(){
 if alive app || alive boost || alive tunnel; then echo "Managed services already exist; use restart or status."; return 1; fi
 if pgrep -f '[n]ext-server|[s]cripts/boost-worker.mjs|[s]cripts/promotion-worker.mjs' >/dev/null; then echo "Stop existing manually started ReachBoost processes first."; return 1; fi
 [[ -f .env.local ]] || { echo "Missing .env.local"; return 1; }
 command -v railway >/dev/null
 if ! ssh-add -l >/dev/null 2>&1; then eval "$(ssh-agent -s 9>&-)" >/dev/null; ssh-add ~/.ssh/id_ed25519 9>&-; fi
 trap 'stop' ERR
 launch tunnel railway connect Postgres --tunnel-only
 local port=""
 for ((i=0;i<60;i++)); do
   alive tunnel || { echo "Tunnel stopped; inspect Railway authentication privately."; return 1; }
   port=$(sed -nE 's/.*Port:[[:space:]]*([0-9]+).*/\1/p' "$state/tunnel.log" | tail -1)
   [[ "$port" =~ ^[0-9]+$ ]] && break
   sleep 1
 done
 [[ "$port" =~ ^[0-9]+$ ]] || { echo "Tunnel port not detected"; return 1; }
 grep -qE '^DATABASE_URL=.*@127\.0\.0\.1:[0-9]+/' .env.local
 sed -i "/^DATABASE_URL=/s/@127\\.0\\.0\\.1:[0-9]*/@127.0.0.1:$port/" .env.local
 # Tunnel output may contain credentials; never print it.
 : > "$state/tunnel.log"
 npm run db:migrate
 node --test scripts/distribution-selector.test.mjs
 launch app npm run dev -- --port 3000
 local ready=0
 for ((i=0;i<60;i++)); do
   if curl -fsS --max-time 3 http://127.0.0.1:3000/api/health >/dev/null 2>&1; then ready=1; break; fi
   sleep 1
 done
 [[ "$ready" == 1 ]] || { echo "Application health check failed"; return 1; }
 launch boost node --env-file=.env.local scripts/boost-worker.mjs
 sleep 2
 alive boost
 trap - ERR
 echo "ReachBoost started. Publishing is off. Run npm run reachboost:publish to apply approved posts and video edits."
 status
}
publish(){
 alive app || { echo "Start ReachBoost first."; return 1; }
 if alive promotion; then echo "Publishing is already on."; return 0; fi
 launch promotion node --env-file=.env.local scripts/promotion-worker.mjs
 sleep 2
 alive promotion || { echo "Publishing worker stopped; check .reachboost-runtime/promotion.log"; return 1; }
 echo "Publishing is on. Approved posts and video edits will now go out."
}
case "${1:-status}" in
 start) start;;
 stop) stop;;
 restart) stop; sleep 2; start;;
 status) status;;
 publish) publish;;
 *) echo "Usage: start|stop|restart|status|publish"; exit 2;;
esac
