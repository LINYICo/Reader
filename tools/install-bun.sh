set -euo pipefail
cd "$(dirname "$0")/.."
curl -fsSL https://bun.sh/install | BUN_INSTALL="$PWD/.bun" SHELL=/bin/sh bash
.bun/bin/bun --version
