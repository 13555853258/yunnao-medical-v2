#!/usr/bin/env bash
# Start the five local frontends. Run the backend separately with make up.
set -euo pipefail
cd "$(dirname "$0")/.."
export VITE_API_BASE_URL="${VITE_API_BASE_URL:-http://127.0.0.1:8080}"
export VITE_DOCTOR_API_MODE=unified VITE_PATIENT_API_MODE=unified
export VITE_LAB_API_MODE=unified VITE_PHARMACY_API_MODE=unified
projects=(lab patient doctor pharmacy dispenser)
ports=(5176 5177 5178 5179 5180)
for app in "${projects[@]}"; do
  if [[ ! -x "$app-frontend/node_modules/.bin/vite" ]]; then
    (cd "$app-frontend" && npm ci)
  fi
done

pids=()
stop_servers() {
  for pid in "${pids[@]}"; do
    kill "$pid" 2>/dev/null || true
  done
  wait || true
}
trap stop_servers EXIT
trap 'exit 130' INT TERM
for i in "${!projects[@]}"; do
  app="${projects[$i]}"
  port="${ports[$i]}"
  (
    cd "$app-frontend"
    if [[ "$app" == patient ]]; then
      exec node_modules/.bin/uni --host 127.0.0.1 --port "$port"
    fi
    exec node_modules/.bin/vite --host 127.0.0.1 --port "$port" --strictPort
  ) &
  pids+=("$!")
done
wait -n
