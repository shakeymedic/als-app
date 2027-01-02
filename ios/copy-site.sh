#!/bin/sh
# Copies the web app into ios/site for the iPhone/iPad app, the same way android/app/build.gradle.kts does
# for Android: index.html, vendor/ and icons/, without the service worker (the files are already on the
# device). The app adds ios-bridge.js itself, so index.html needs no change for it.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/.." && pwd)
rm -rf "$here/site"
mkdir -p "$here/site"
cp -R "$root/vendor" "$root/icons" "$here/site/"
sed 's#<script src="sw-register.js"></script>##' "$root/index.html" > "$here/site/index.html"
if grep -q 'sw-register.js' "$here/site/index.html"; then
  echo "index.html still registers the service worker: update ios/copy-site.sh" >&2; exit 1
fi
if grep -q 'raw.githubusercontent.com' "$here/site/index.html"; then
  echo "index.html loads something from GitHub: bundle it instead" >&2; exit 1
fi
echo "Copied the web app to ios/site"
