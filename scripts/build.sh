#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
rm -rf dist
mkdir -p dist/server dist/.openai dist/drizzle
node --input-type=module - <<'JS'
import fs from 'node:fs';
const get=p=>fs.readFileSync(p,'utf8');
const pre=['const PAGE='+JSON.stringify(get('worker/page.html'))+';','const CSS='+JSON.stringify(get('worker/style.css'))+';','const CLIENT='+JSON.stringify(get('worker/storage.js')+'\n'+get('worker/legal-ui.js')+'\n'+get('worker/client.js'))+';','const LEGAL='+get('worker/legal-content.json')+';'].join('\n');
fs.writeFileSync('dist/server/index.js',pre+'\n'+get('worker/maintenance-auth.js')+'\n'+get('worker/index.js'));
JS
cp .openai/hosting.json dist/.openai/
cp drizzle/*.sql dist/drizzle/
echo "Built JourStory"
