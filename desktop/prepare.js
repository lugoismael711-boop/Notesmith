// Copy the app's own files into web/, for the program to be built from (the same files as the web version).
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..'), out = path.join(__dirname, 'web');
fs.rmSync(out, { recursive: true, force: true });
for (const f of ['index.html', 'manifest.webmanifest', 'css', 'js', 'icons']) fs.cpSync(path.join(root, f), path.join(out, f), { recursive: true });
// the version comes from the app itself
const v = /VERSION = '([\d.]+)'/.exec(fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8'))[1];
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
if (pkg.version !== v) { pkg.version = v; fs.writeFileSync(path.join(__dirname, 'package.json'), JSON.stringify(pkg, null, 2) + '\n'); }
console.log(`web/ ready for Notesmith ${v}`);
