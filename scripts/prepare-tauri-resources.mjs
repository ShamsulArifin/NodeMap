import fs from 'fs';
import path from 'path';

const root = path.resolve(process.cwd());
const stage = path.join(root, 'src-tauri', 'app-core');
const nodeModules = path.join(root, 'node_modules');

fs.rmSync(stage, { recursive: true, force: true });
fs.mkdirSync(stage, { recursive: true });

const copy = (from, to) => {
  if (!fs.existsSync(from)) return;
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.cpSync(from, to, { recursive: true });
};

copy(path.join(root, 'server'), path.join(stage, 'server'));
copy(path.join(root, 'dist'), path.join(stage, 'dist'));
copy(path.join(root, 'package.json'), path.join(stage, 'package.json'));

// Copy only the production dependency closure so the Rust bundle stays small.
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const queue = Object.keys(manifest.dependencies || {});
const seen = new Set();

while (queue.length) {
  const name = queue.shift();
  if (seen.has(name)) continue;
  seen.add(name);
  const directory = path.join(nodeModules, name);
  if (!fs.existsSync(path.join(directory, 'package.json'))) continue;
  const packageManifest = JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8'));
  Object.keys(packageManifest.dependencies || {}).forEach((dependency) => queue.push(dependency));
}

for (const name of seen) {
  copy(path.join(nodeModules, name), path.join(stage, 'node_modules', name));
}

console.log(`Prepared Tauri resources in ${stage}`);
