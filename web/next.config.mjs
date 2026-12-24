import path from 'node:path';

// The build is plain files in web/out, which the server (api/) sends. "npm run dev" in web/ takes the rest from port 3000
const dev = process.env.NODE_ENV === 'development';
const SERVER = 'http://localhost:3000';

export default {
    trailingSlash: true,
    agentRules: false,
    turbopack: { root: path.join(import.meta.dirname, '..') },
    ...(dev
        ? { rewrites: async () => ['api', 'js', 'games', 'play'].map(p => ({ source: `/${p}/:path*`, destination: `${SERVER}/${p}/:path*` })).concat({ source: '/style.css', destination: `${SERVER}/style.css` }) }
        : { output: 'export' })
};
