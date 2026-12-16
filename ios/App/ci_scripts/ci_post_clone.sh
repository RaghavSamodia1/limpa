#!/bin/sh
# Xcode Cloud runs this right after it clones the repository and before it resolves the Swift packages.
# The iOS project's packages sit in node_modules/ and in folders `npx cap sync ios` makes, which are not in git,
# so make them here, as `npm run cap:ios` does on a Mac. Capacitor's command line needs Node 24 or newer.
set -e
export HOMEBREW_NO_AUTO_UPDATE=1 HOMEBREW_NO_INSTALL_CLEANUP=1
major=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
if [ "$major" -lt 24 ]; then
  brew install node
  eval "$(brew shellenv)"
fi
node -v
cd "${CI_PRIMARY_REPOSITORY_PATH:-$(dirname "$0")/../../..}"
npm install --no-audit --no-fund
node tools/build-www.js
npx cap sync ios
