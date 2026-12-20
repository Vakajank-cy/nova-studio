// Builds the web version of Nova Studio into dist/web (for GitHub Pages and the phone/tablet apps).
//   node scripts/build-web.js
// The page is the same as the desktop one; web/web-host.js stands in for the Electron side.
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'dist', 'web');
const version = require(path.join(root, 'package.json')).version;

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const copy = (from, to = from) => fs.cpSync(path.join(root, from), path.join(out, to), { recursive: true });

for (const f of ['i18n.js', 'renderer.js', 'git-view.js', 'tutor.js', 'designer.js', 'icons.js', 'style.css', 'vendor']) copy(f);
copy('assets/icon.png', 'icon.png');
copy('node_modules/monaco-editor/min/vs', 'node_modules/monaco-editor/min/vs');

// the project templates, readable by the page
const T = require(path.join(root, 'templates.js'));
fs.writeFileSync(path.join(out, 'templates.js'), 'window.NOVA_TEMPLATES = ' + JSON.stringify(T) + ';\n');
fs.writeFileSync(path.join(out, 'web-host.js'), fs.readFileSync(path.join(root, 'web', 'web-host.js'), 'utf8').replace('__VERSION__', version));

let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
// the desktop page only allows its own files; the web page also talks to Gemini
html = html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\s*/i, '');
const head = `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="description" content="Nova Studio in your browser: write web apps with live preview, a visual designer and a code tutor.">
<link rel="icon" href="icon.png"><link rel="manifest" href="manifest.webmanifest">
<link rel="stylesheet" href="web.css">`;
html = html.replace('</head>', head + '\n</head>');
html = html.replace('<script src="icons.js"></script>', '<script src="web-host.js"></script>\n<script src="templates.js"></script>\n<script src="icons.js"></script>');
if (!html.includes('web-host.js')) throw new Error('could not add web-host.js to index.html');
fs.writeFileSync(path.join(out, 'index.html'), html);
copy('web/web.css', 'web.css');
fs.writeFileSync(path.join(out, 'manifest.webmanifest'), JSON.stringify({
  name: 'Nova Studio', short_name: 'Nova Studio', start_url: '.', display: 'standalone', background_color: '#0e1020', theme_color: '#0e1020',
  icons: [{ src: 'icon.png', sizes: '512x512', type: 'image/png' }]
}, null, 2));
fs.writeFileSync(path.join(out, '.nojekyll'), '');
console.log('Nova Studio ' + version + ' for the web is in ' + path.relative(root, out));
