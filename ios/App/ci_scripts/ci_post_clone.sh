#!/bin/sh
# Xcode Cloud runs this right after it clones the repository and before it resolves the Swift packages.
# The iOS project's packages sit in node_modules/ and in folders `npx cap sync ios` makes, which are not in git,
# so make them here, as `npm run cap:ios` does on a Mac. Capacitor's command line needs Node 24 or newer.
# Node comes straight from nodejs.org as one file, checked against its published SHA-256: on build 4 (16 Dec 2026)
# Homebrew's install of node and its 21 dependencies broke mid-download.
set -e
NODE_VERSION=24.24.0
major=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
if [ "$major" -lt 24 ]; then
  case "$(uname -m)" in
    arm64) arch=arm64; sum=a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14 ;;
    *) arch=x64; sum=584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272 ;;
  esac
  name="node-v$NODE_VERSION-darwin-$arch"
  dir="${TMPDIR:-/tmp}/node"
  mkdir -p "$dir"
  curl -fsSL --retry 4 --retry-delay 5 -o "$dir/$name.tar.gz" "https://nodejs.org/dist/v$NODE_VERSION/$name.tar.gz"
  echo "$sum  $dir/$name.tar.gz" | shasum -a 256 -c -
  tar -xzf "$dir/$name.tar.gz" -C "$dir"
  export PATH="$dir/$name/bin:$PATH"
fi
node -v
cd "${CI_PRIMARY_REPOSITORY_PATH:-$(dirname "$0")/../../..}"
npm install --no-audit --no-fund
node tools/build-www.js
npx cap sync ios
