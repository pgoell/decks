#!/bin/sh
# Reruns every check design.md tags [R]. Needs Node 22+, network for npm, and google-chrome.
set -e; cd "$(dirname "$0")"
npm i --no-audit --no-fund pptxgenjs >/dev/null
node make.mjs && node carry.mjs
node ops.mjs
mkdir -p ts/node_modules/x
echo 'export const a: number = 1;' > ts/node_modules/x/index.ts
echo '{"name":"x","type":"module","exports":"./index.ts"}' > ts/node_modules/x/package.json
echo 'import {a} from "x"; console.log(a)' > ts/m.mjs
if (cd ts && node m.mjs) >ts/out.txt 2>&1; then echo 'Node ran TypeScript from node_modules' >&2; exit 1; fi
grep -om1 'ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING' ts/out.txt
google-chrome --headless=new --no-sandbox --disable-gpu --window-size=1920,1080 --screenshot=shot.png shot.html >/dev/null 2>&1; file shot.png
command -v soffice libreoffice || echo "no LibreOffice on this box"
