#!/usr/bin/env bash
#
# Assemble a ready-to-run DeskFlow release for a Unix target.
#
# Usage: scripts/package-release.sh <version> <target> <binary> <output-dir>
#
# The output directory receives:
#   deskflow-<version>-<target>.tar.gz
#   deskflow-<version>-<target>.tar.gz.sha256
#
# Run from anywhere; paths are resolved from this script's repository.
set -euo pipefail

if [[ $# -ne 4 ]]; then
    echo "usage: $0 <version> <target> <binary> <output-dir>" >&2
    exit 2
fi

VERSION="$1"
TARGET="$2"
BINARY="$3"
OUTPUT_DIR="$4"

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NAME="deskflow-${VERSION}-${TARGET}"
ARCHIVE="${NAME}.tar.gz"

if [[ "$BINARY" != /* ]]; then
    BINARY="${ROOT}/${BINARY}"
fi
if [[ ! -x "$BINARY" && ! -f "$BINARY" ]]; then
    echo "error: binary not found at ${BINARY}" >&2
    exit 1
fi
if [[ ! -f "${ROOT}/public/build/manifest.json" ]]; then
    echo "error: ${ROOT}/public/build/manifest.json is missing; run \`npm run build\` first" >&2
    exit 1
fi
if [[ ! -d "${ROOT}/resources/views" ]]; then
    echo "error: ${ROOT}/resources/views is missing" >&2
    exit 1
fi

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

PACKAGE="${STAGE}/${NAME}"
mkdir -p "$PACKAGE"

cp "$BINARY" "${PACKAGE}/deskflow"
chmod +x "${PACKAGE}/deskflow"

# public/build holds the compiled frontend; public/storage is a deploy-time symlink and
# public/hot is the Vite dev-server marker, neither belongs in a release.
cp -R "${ROOT}/public" "${PACKAGE}/public"
rm -f "${PACKAGE}/public/hot"
rm -rf "${PACKAGE}/public/storage"

mkdir -p "${PACKAGE}/resources"
cp -R "${ROOT}/resources/views" "${PACKAGE}/resources/views"
cp "${ROOT}/.env.example" "${PACKAGE}/.env.example"
cp "${ROOT}/LICENSE.md" "${PACKAGE}/LICENSE.md"
cp "${ROOT}/docs/RELEASE.md" "${PACKAGE}/README-RELEASE.md"

for directory in \
    app \
    app/public \
    framework/cache/data \
    framework/sessions \
    framework/views \
    logs; do
    mkdir -p "${PACKAGE}/storage/${directory}"
    touch "${PACKAGE}/storage/${directory}/.gitkeep"
done

cat > "${PACKAGE}/start.sh" <<'EOF'
#!/usr/bin/env bash
# Start DeskFlow (web app, queue worker and realtime) from this directory.
set -euo pipefail
cd "$(dirname "$0")"

# macOS: release binaries are not notarized, so Gatekeeper kills a downloaded
# binary ("deskflow" Not Opened). Running this script is the user's go-ahead,
# so clear the download quarantine flag from this folder before starting.
if [[ "$(uname -s)" == "Darwin" ]] && xattr -p com.apple.quarantine ./deskflow >/dev/null 2>&1; then
    echo "Removing the macOS download quarantine flag from $(pwd) ..."
    xattr -dr com.apple.quarantine . || {
        echo "Could not remove it. Run: xattr -dr com.apple.quarantine \"$(pwd)\"" >&2
        exit 1
    }
fi

exec ./deskflow start "$@"
EOF
chmod +x "${PACKAGE}/start.sh"

mkdir -p "$OUTPUT_DIR"
tar -czf "${OUTPUT_DIR}/${ARCHIVE}" -C "$STAGE" "$NAME"

if command -v sha256sum >/dev/null 2>&1; then
    (cd "$OUTPUT_DIR" && sha256sum "$ARCHIVE" > "${ARCHIVE}.sha256")
else
    (cd "$OUTPUT_DIR" && shasum -a 256 "$ARCHIVE" > "${ARCHIVE}.sha256")
fi

echo "Packaged ${OUTPUT_DIR}/${ARCHIVE}"
