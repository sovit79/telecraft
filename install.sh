#!/usr/bin/env sh
set -eu

REPO_URL="${TELECRAFT_REPO:-https://github.com/sovit79/telecraft.git}"
TARGET_DIR="${TELECRAFT_DIR:-telecraft}"
PROFILE="${TELECRAFT_PROFILE:-}"

echo "Installing TeleCraft from ${REPO_URL}..."

if [ -d "${TARGET_DIR}/.git" ]; then
  echo "Updating existing ${TARGET_DIR}..."
  git -C "${TARGET_DIR}" pull --ff-only
else
  git clone "${REPO_URL}" "${TARGET_DIR}"
fi

cd "${TARGET_DIR}"
npm install
npm run build

if [ -n "${PROFILE}" ]; then
  node dist/cli/index.js init --profile "${PROFILE}"
else
  node dist/cli/index.js init
fi
