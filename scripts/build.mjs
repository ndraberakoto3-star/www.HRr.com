import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'public');
const target = path.join(root, 'dist');

await fs.rm(target, { recursive: true, force: true });
await fs.mkdir(target, { recursive: true });
await fs.cp(source, target, { recursive: true });

const files = await fs.readdir(target);
console.log(`Build ALLINONE : ${files.length} fichier(s) copié(s) dans dist/ (${files.join(', ')})`);
