// What the game window may do with an address: show a game, go back to the lobby, or nothing
export function decide(url: string, server: string): 'show' | 'lobby' | 'refuse' {
    if (url === 'about:blank') return 'show';
    if (url !== server && !url.startsWith(`${server}/`)) return 'refuse';
    const path = url.slice(server.length).split(/[?#]/)[0];
    return path === '' || path === '/' ? 'lobby' : /^\/play\/[\w-]+\/?$/.test(path) ? 'show' : 'refuse';
}
