#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR"
PORT="${PORT:-3000}"
WEB_DIR="${OPENCODE_WEB_DIR:-/home/runner/work/_temp/omgithub-web}"
export PORT PROJECT_DIR WEB_DIR

/usr/bin/time -p npm install --ignore-scripts --no-audit --no-fund
/usr/bin/time -p mkdir -p "$PROJECT_DIR/dist" "$WEB_DIR"
/usr/bin/time -p cp "$PROJECT_DIR/index.html" "$PROJECT_DIR/app.js" "$PROJECT_DIR/styles.css" "$PROJECT_DIR/dist/"
/usr/bin/time -p node -e 'const fs=require("node:fs"); fs.writeFileSync(process.env.WEB_DIR+"/deployment-output.json", JSON.stringify({project:process.env.PROJECT_DIR,directory:process.env.PROJECT_DIR+"/dist"}, null, 2)+"\n")'

# Keep the server attached to this process so the controller can supervise it.
/usr/bin/time -p python3 -m http.server "$PORT" --bind 0.0.0.0 --directory "$PROJECT_DIR/dist"
