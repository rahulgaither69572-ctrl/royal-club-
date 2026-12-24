// Builds the website, but only when something in web/ changed since the last build, so that "npm start" stays quick
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const HERE = import.meta.dirname;
const newest = file => {
    const stat = statSync(file);
    return stat.isDirectory() ? Math.max(0, ...readdirSync(file).map(name => newest(path.join(file, name)))) : stat.mtimeMs;
};
const sources = ['app', 'components', 'lib', 'types', '../games/rummyHand.js', '../games/lotteryRules.js', 'package.json', 'next.config.mjs', 'tsconfig.json', '../package-lock.json'];
const result = path.join(HERE, 'out', 'index.html');
if (existsSync(result) && statSync(result).mtimeMs > Math.max(...sources.map(name => newest(path.join(HERE, name))))) {
    console.log('Website: no changes since the last build.');
} else {
    execSync('npm run build', { cwd: HERE, stdio: 'inherit', env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' } });
}
