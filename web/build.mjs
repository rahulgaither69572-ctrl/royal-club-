// Builds the website, but only when something in web/ changed since the last build, so that "npm start" stays quick
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const HERE = import.meta.dirname;
const newest = file => {
    const stat = statSync(file);
    return stat.isDirectory() ? Math.max(0, ...readdirSync(file).map(name => newest(path.join(file, name)))) : stat.mtimeMs;
};
const sources = ['app', 'components', 'lib', 'types', '../games', 'package.json', 'next.config.mjs', 'tsconfig.json', '../package-lock.json'];
const result = path.join(HERE, 'out', 'index.html');
if (existsSync(result) && statSync(result).mtimeMs > Math.max(...sources.map(name => newest(path.join(HERE, name))))) {
    console.log('Website: no changes since the last build.');
} else {
    execSync('npm run build', { cwd: HERE, stdio: 'inherit', env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' } });
    // Small copies for the way to the browser (api/src/server.ts). Phaser alone is 1.5 MB
    const files = path.join(HERE, 'out', '_next', 'static');
    for (const name of readdirSync(files, { recursive: true }).filter(n => /\.(js|css)$/.test(n))) {
        const file = path.join(files, name);
        writeFileSync(`${file}.gz`, gzipSync(readFileSync(file)));
    }
}
