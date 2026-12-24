// Lobby: game catalogue, category filter and search
// art: SVG drawn on a 160x110 canvas over the tile colour
const LOBBY_GAMES = [
    {
        view: 'game-aviator', title: 'Aviator', tag: 'Live rounds', cats: 'crash', words: 'crash plane', color: '#7c2f3a',
        art: '<path d="M0 98C60 96 98 80 126 34V110H0Z" fill="#5f222c"/><path d="M0 98C60 96 98 80 126 34" fill="none" stroke="#f2d9a6" stroke-width="3"/><g transform="translate(126 34) rotate(-32)"><path d="M-22 0Q0-8 22 0Q0 8-22 0Z" fill="#f6efe0"/><path d="M-4 0L-14-20H-6L8 0L-6 20H-14Z" fill="#dcb15c"/><path d="M-20 0L-26-9H-20L-13 0Z" fill="#dcb15c"/></g>'
    },
    {
        view: 'game-mines', title: 'Mines', tag: '98% RTP', cats: 'mines', words: 'gems bomb grid', color: '#1f5c4c',
        art: '<g fill="#174639"><rect x="37" y="12" width="26" height="26" rx="5"/><rect x="67" y="12" width="26" height="26" rx="5"/><rect x="97" y="42" width="26" height="26" rx="5"/><rect x="37" y="72" width="26" height="26" rx="5"/><rect x="97" y="72" width="26" height="26" rx="5"/></g><g fill="#2f8069"><rect x="97" y="12" width="26" height="26" rx="5"/><rect x="37" y="42" width="26" height="26" rx="5"/><rect x="67" y="42" width="26" height="26" rx="5"/><rect x="67" y="72" width="26" height="26" rx="5"/></g><g fill="#a9ecd2"><path d="M110 17l8 8-8 9-8-9Z"/><path d="M50 47l8 8-8 9-8-9Z"/><path d="M80 77l8 8-8 9-8-9Z"/></g><circle cx="80" cy="56" r="8" fill="#1c1f22"/><path d="M85 50l5-6" stroke="#dcb15c" stroke-width="2.5"/>'
    },
    {
        view: 'game-color', title: 'Win Go', tag: '30s to 5 min', cats: 'lottery', words: 'wingo red green violet color prediction', color: '#3a3f63',
        art: '<circle cx="46" cy="55" r="24" fill="#3f9d70"/><circle cx="114" cy="55" r="24" fill="#c5524f"/><circle cx="80" cy="55" r="30" fill="#8662ad"/><circle cx="80" cy="55" r="17" fill="#f6f1e6"/><text x="80" y="63" text-anchor="middle" font-size="23" font-weight="800" fill="#3a3f63">7</text>'
    },
    {
        view: 'game-teen-patti', title: '3 Patti', tag: '2-5 real players', cats: 'card', words: 'teen patti cards', color: '#6b4423',
        art: '<g stroke="#d9d2c2"><g transform="rotate(-16 80 120)"><rect x="59" y="24" width="42" height="60" rx="5" fill="#fbf8f0"/><text x="66" y="42" font-size="15" font-weight="800" fill="#1c1f22" stroke="none">A</text></g><rect x="59" y="22" width="42" height="60" rx="5" fill="#fbf8f0"/><g transform="rotate(16 80 120)"><rect x="59" y="24" width="42" height="60" rx="5" fill="#fbf8f0"/><path d="M80 66c-14-10-13-22-6-22 4 0 6 4 6 6 0-2 2-6 6-6 7 0 8 12-6 22Z" fill="#c5423f" stroke="none"/><text x="66" y="41" font-size="15" font-weight="800" fill="#c5423f" stroke="none">A</text></g></g>'
    },
    {
        view: 'game-rummy', title: 'Indian Rummy', tag: '2-6 real players', cats: 'card', words: 'rummy 13 cards sequence', color: '#23506b',
        art: '<g font-size="14" font-weight="800"><g fill="#fbf8f0" stroke="#c8d3d9"><rect x="22" y="28" width="40" height="56" rx="5"/><rect x="42" y="28" width="40" height="56" rx="5"/><rect x="62" y="28" width="40" height="56" rx="5"/></g><g fill="#c5423f"><text x="28" y="45">5</text><text x="48" y="45">6</text><text x="68" y="45">7</text><path d="M84 72c-11-8-10-17-5-17 3 0 5 3 5 5 0-2 2-5 5-5 5 0 6 9-5 17Z"/></g><rect x="108" y="28" width="40" height="56" rx="5" fill="#dcb15c"/><path d="M128 44l3.6 8 8.4 1-6 6 1.5 8.5-7.5-4-7.5 4L122 59l-6-6 8.4-1Z" fill="#6d4d12"/></g>'
    },
    {
        view: 'game-coin-flip', title: 'Coin Flip', tag: '1.96x', cats: 'crash', words: 'coin flip toss heads tails sikka', color: '#2b4a5e',
        art: '<ellipse cx="80" cy="96" rx="34" ry="5" fill="#1f3645"/><g fill="none" stroke="#8db0c4" stroke-width="2.5" stroke-linecap="round"><path d="M30 74q-8-22 4-42"/><path d="M130 74q8-22-4-42"/></g><circle cx="84" cy="50" r="34" fill="#a87f33"/><circle cx="80" cy="50" r="34" fill="#dcb15c"/><circle cx="80" cy="50" r="27" fill="none" stroke="#a87f33" stroke-width="2.5"/><text x="80" y="61" text-anchor="middle" font-size="31" font-weight="800" fill="#5a3b0c">H</text>'
    },
    {
        view: 'game-dragon-tiger', title: 'Dragon vs Tiger', tag: 'Live rounds', cats: 'card', words: 'dragon tiger', color: '#472a3f',
        art: '<path d="M0 0H92L68 110H0Z" fill="#8a3535"/><path d="M92 0H160V110H68Z" fill="#2f4a75"/><rect x="24" y="26" width="40" height="57" rx="5" fill="#fbf8f0"/><rect x="96" y="26" width="40" height="57" rx="5" fill="#fbf8f0"/><text x="44" y="64" text-anchor="middle" font-size="28" font-weight="800" fill="#8a3535">K</text><text x="116" y="64" text-anchor="middle" font-size="28" font-weight="800" fill="#2f4a75">Q</text>'
    },
    {
        view: 'game-andar-bahar', title: 'Andar Bahar', tag: 'Up to 2x', cats: 'card', words: 'andar bahar joker', color: '#1f5560',
        art: '<rect x="61" y="14" width="38" height="52" rx="5" fill="#dcb15c"/><text x="80" y="48" text-anchor="middle" font-size="24" font-weight="800" fill="#4e370d">J</text><g fill="#fbf8f0" stroke="#bfcfd2"><rect x="14" y="52" width="32" height="44" rx="4"/><rect x="26" y="52" width="32" height="44" rx="4"/><rect x="102" y="52" width="32" height="44" rx="4"/><rect x="114" y="52" width="32" height="44" rx="4"/></g><circle cx="42" cy="74" r="6" fill="#c5423f"/><circle cx="130" cy="74" r="6" fill="#1c1f22"/>'
    },
    {
        view: 'game-sky-builder', title: 'Sky Builder', tag: '97% RTP', cats: 'mines', words: 'tower rush floors crane build cash out', color: '#2f8fae',
        art: '<path d="M0 78H160V110H0Z" fill="#c9a26a"/><path d="M0 60Q30 38 56 62T112 64T160 56V80H0Z" fill="#5f8f6a"/><path d="M80 0V12" stroke="#4a3520" stroke-width="2"/><path d="M80 12L64 22H96Z" fill="none" stroke="#4a3520" stroke-width="2"/><use href="#sb-art-floor0" x="61" y="20" width="38" height="32"/><use href="#sb-art-gold" x="61" y="56" width="38" height="32"/>'
    },
    {
        view: 'game-gem-temple', title: 'Gem Temple', tag: '97% RTP', cats: 'slot', words: 'slot gems jewel reels multiplier lucky wheel', color: '#6a3b22',
        art: '<rect x="18" y="16" width="124" height="80" rx="8" fill="#a9683f"/><rect x="25" y="24" width="80" height="64" fill="#e9d3a4"/><rect x="111" y="24" width="24" height="64" fill="#7d2028"/><use href="#gt-ruby" x="27" y="43" width="25" height="25"/><use href="#gt-wild" x="52" y="42" width="27" height="27"/><use href="#gt-ruby" x="79" y="43" width="25" height="25"/><text x="123" y="62" text-anchor="middle" font-size="15" font-weight="800" fill="#ffd566">10x</text><path d="M25 56H105" stroke="#dcb15c" stroke-width="2" opacity=".6"/>'
    },
    {
        view: 'game-fortune-gems', title: 'Fortune Gems', tag: '97% RTP', cats: 'slot', words: 'slot jewel reels', color: '#7a4a1d',
        art: '<rect x="22" y="22" width="116" height="66" rx="8" fill="#4f2e10"/><g fill="#f5ead4"><rect x="28" y="28" width="32" height="54" rx="4"/><rect x="64" y="28" width="32" height="54" rx="4"/><rect x="100" y="28" width="32" height="54" rx="4"/></g><g fill="#b5403d"><path d="M36 48h16l5 7-13 14-13-14Z"/><path d="M72 48h16l5 7-13 14-13-14Z"/><path d="M108 48h16l5 7-13 14-13-14Z"/></g>'
    },
    {
        view: 'game-chicken-road', title: 'Chicken Road', tag: 'Max 100x', cats: 'mines arcade', words: 'chicken run lanes', color: '#4a5a2c',
        art: '<path d="M0 34H160V92H0Z" fill="#33383c"/><path d="M8 63H152" stroke="#e8dfc8" stroke-width="3" stroke-dasharray="14 10"/><g><rect x="98" y="68" width="44" height="17" rx="5" fill="#c5524f"/><circle cx="108" cy="86" r="5" fill="#15191c"/><circle cx="132" cy="86" r="5" fill="#15191c"/></g><ellipse cx="50" cy="52" rx="17" ry="14" fill="#fbf8f0"/><circle cx="64" cy="38" r="9" fill="#fbf8f0"/><path d="M72 37l9 3-9 4Z" fill="#dcb15c"/><path d="M58 30q3-7 6-1 4-6 6 2Z" fill="#c5423f"/><circle cx="66" cy="37" r="1.6" fill="#15191c"/><path d="M45 65v9M55 65v9" stroke="#dcb15c" stroke-width="2.5"/>'
    },
    {
        view: 'game-tower-rush', title: 'Tower Rush', tag: 'Max 6,364x', cats: 'mines arcade', words: 'tower x climb doors', color: '#4b3b6b',
        art: '<g fill="#37294f"><rect x="50" y="76" width="60" height="22" rx="3"/><rect x="54" y="52" width="52" height="22" rx="3"/><rect x="58" y="28" width="44" height="22" rx="3"/></g><g fill="#dcb15c"><rect x="74" y="80" width="12" height="18" rx="2"/><rect x="74" y="56" width="12" height="18" rx="2"/><rect x="74" y="32" width="12" height="18" rx="2"/></g><path d="M80 28V8" stroke="#e9dff7" stroke-width="2.5"/><path d="M81 8l18 6-18 6Z" fill="#c5524f"/>'
    },
    {
        view: 'game-crash', title: 'Crash', tag: 'Live rounds', cats: 'crash', words: 'crash graph multiplier cash out live', color: '#3b3468',
        art: '<g stroke="#574e8c" stroke-width="1.5"><path d="M24 30H144M24 56H144M24 82H144"/></g><path d="M24 14V96H146" fill="none" stroke="#8d84c4" stroke-width="2.5"/><path d="M24 94C70 92 100 78 122 30V96H24Z" fill="#45c486" opacity=".25"/><path d="M24 94C70 92 100 78 122 30" fill="none" stroke="#45c486" stroke-width="4" stroke-linecap="round"/><circle cx="122" cy="30" r="7" fill="#f6f1e6"/><text x="36" y="48" font-size="22" font-weight="800" fill="#f6f1e6">2.4x</text>'
    },
    {
        view: 'game-limbo', title: 'Limbo', tag: '99% RTP', cats: 'crash', words: 'limbo rocket multiplier', color: '#24476e',
        art: '<g fill="#8db0d6"><circle cx="24" cy="24" r="2"/><circle cx="132" cy="36" r="2"/><circle cx="118" cy="86" r="2"/><circle cx="38" cy="78" r="2"/></g><g transform="rotate(28 80 55)"><path d="M80 10c14 14 15 34 11 52H69C65 44 66 24 80 10Z" fill="#f6f1e6"/><circle cx="80" cy="37" r="6" fill="#24476e"/><path d="M69 48l-11 18 13-4ZM91 48l11 18-13-4Z" fill="#c5524f"/><path d="M74 66h12l-6 22Z" fill="#dcb15c"/></g>'
    },
    {
        view: 'game-dice', title: 'Dice', tag: '98.5% RTP', cats: 'crash', words: 'dice roll over under', color: '#2f6b5a',
        art: '<g transform="rotate(-10 58 58)"><rect x="34" y="34" width="46" height="46" rx="9" fill="#fbf8f0"/><g fill="#1f4a3e"><circle cx="46" cy="46" r="4"/><circle cx="68" cy="46" r="4"/><circle cx="57" cy="57" r="4"/><circle cx="46" cy="68" r="4"/><circle cx="68" cy="68" r="4"/></g></g><g transform="rotate(14 110 52)"><rect x="90" y="30" width="40" height="40" rx="8" fill="#dcb15c"/><g fill="#4e370d"><circle cx="101" cy="41" r="3.5"/><circle cx="110" cy="50" r="3.5"/><circle cx="119" cy="59" r="3.5"/></g></g>'
    },
    {
        view: 'game-balloon', title: 'Balloon Mania', tag: '97% RTP', cats: 'crash arcade', words: 'balloon pump', color: '#7a3a5c',
        art: '<path d="M80 78q-8 12 2 26" fill="none" stroke="#f0d6e2" stroke-width="2"/><ellipse cx="80" cy="44" rx="27" ry="33" fill="#d9668f"/><path d="M75 76h10l-5-6Z" fill="#b84b73"/><ellipse cx="70" cy="32" rx="6" ry="10" fill="#eca3bd" transform="rotate(20 70 32)"/>'
    },
    {
        view: 'game-wheelout', title: 'Wheel Out', tag: 'Max 50x', cats: 'slot', words: 'bonus wheel spin', color: '#54406e',
        art: '<circle cx="80" cy="58" r="41" fill="#dcb15c"/><g transform="translate(80 58)"><path d="M0 0V-37A37 37 0 0 1 35-11Z" fill="#8a3b3f"/><path d="M0 0L35-11A37 37 0 0 1 22 30Z" fill="#31507a"/><path d="M0 0L22 30A37 37 0 0 1-22 30Z" fill="#2f7a5f"/><path d="M0 0L-22 30A37 37 0 0 1-35-11Z" fill="#a4622f"/><path d="M0 0L-35-11A37 37 0 0 1 0-37Z" fill="#f6f1e6"/><circle r="7" fill="#15191c"/></g><path d="M71 8h18l-9 16Z" fill="#f6f1e6"/>'
    },
    {
        view: 'game-scratch', title: 'Scratch & Win', tag: '97% RTP', cats: 'slot', words: 'scratch ticket', color: '#8a4a2a',
        art: '<g transform="rotate(-6 80 55)"><rect x="34" y="18" width="92" height="74" rx="7" fill="#f6ead0"/><rect x="43" y="28" width="22" height="22" rx="3" fill="#b9b4a7"/><rect x="69" y="28" width="22" height="22" rx="3" fill="#dcb15c"/><rect x="95" y="28" width="22" height="22" rx="3" fill="#b9b4a7"/><rect x="43" y="56" width="74" height="26" rx="3" fill="#b9b4a7"/><path d="M50 74q10-16 18-3t18-4 20 1" fill="none" stroke="#f6ead0" stroke-width="7" stroke-linecap="round"/><text x="80" y="45" text-anchor="middle" font-size="15" font-weight="800" fill="#5a3b0c">₹</text></g>'
    },
    {
        view: 'game-k3', title: 'K3 Lotre', tag: 'Max 207x', cats: 'lottery', words: 'k3 three dice sum', color: '#31594f',
        art: '<g fill="#fbf8f0"><rect x="16" y="37" width="38" height="38" rx="8"/><rect x="61" y="37" width="38" height="38" rx="8"/><rect x="106" y="37" width="38" height="38" rx="8"/></g><g fill="#c5423f"><circle cx="35" cy="56" r="6"/></g><g fill="#22423a"><circle cx="71" cy="47" r="3.5"/><circle cx="80" cy="56" r="3.5"/><circle cx="89" cy="65" r="3.5"/><circle cx="116" cy="47" r="3.5"/><circle cx="134" cy="47" r="3.5"/><circle cx="125" cy="56" r="3.5"/><circle cx="116" cy="65" r="3.5"/><circle cx="134" cy="65" r="3.5"/></g>'
    },
    {
        view: 'game-5d', title: '5D Lotre', tag: 'Max 9x', cats: 'lottery', words: '5d five digits', color: '#6a3f2d',
        art: '<g fill="#f6ead0"><circle cx="24" cy="55" r="13"/><circle cx="52" cy="55" r="13"/><circle cx="80" cy="55" r="13"/><circle cx="108" cy="55" r="13"/></g><circle cx="136" cy="55" r="13" fill="#dcb15c"/><g text-anchor="middle" font-size="15" font-weight="800" fill="#4a2a1c"><text x="24" y="60">4</text><text x="52" y="60">8</text><text x="80" y="60">1</text><text x="108" y="60">9</text><text x="136" y="60">3</text></g>'
    },
    {
        view: 'game-trx', title: 'TRX Win Go', tag: '1 min rounds', cats: 'lottery', words: 'trx tron hash', color: '#6e2f33',
        art: '<path d="M46 55H114" stroke="#c98a8c" stroke-width="4"/><g fill="#4d1f22" stroke="#f0d9c0" stroke-width="2.5"><path d="M36 33l19 11v22L36 77 17 66V44Z"/><path d="M80 33l19 11v22L80 77 61 66V44Z"/><path d="M124 33l19 11v22l-19 11-19-11V44Z"/></g><g text-anchor="middle" font-size="15" font-weight="800" fill="#f0d9c0"><text x="36" y="60">3</text><text x="80" y="60">8</text><text x="124" y="60">5</text></g>'
    },
    {
        view: 'game-tappy-bird', title: 'Tappy Bird', tag: 'Free game', cats: 'arcade', words: 'tappy flappy bird', color: '#2f6581',
        art: '<g fill="#3f8a66"><rect x="104" y="0" width="26" height="34"/><rect x="100" y="28" width="34" height="9" rx="2"/><rect x="104" y="80" width="26" height="30"/><rect x="100" y="76" width="34" height="9" rx="2"/></g><ellipse cx="54" cy="56" rx="20" ry="16" fill="#e7bd5c"/><path d="M38 56q8-12 18 0-8 10-18 0Z" fill="#c4943a"/><path d="M72 52l14 5-13 6Z" fill="#c5524f"/><circle cx="62" cy="49" r="5" fill="#fff"/><circle cx="63.5" cy="49" r="2.2" fill="#15191c"/>'
    },
    {
        view: 'game-aim-and-win', title: 'Aim & Win', tag: 'Free game', cats: 'arcade', words: 'forest arrows vortex target', color: '#4f5b38',
        art: '<circle cx="74" cy="56" r="40" fill="#f6f1e6"/><circle cx="74" cy="56" r="31" fill="#c5524f"/><circle cx="74" cy="56" r="21" fill="#f6f1e6"/><circle cx="74" cy="56" r="11" fill="#c5524f"/><path d="M74 56L128 20" stroke="#2a2118" stroke-width="3.5"/><path d="M121 17l16-10-1 9 9 4-16 8Z" fill="#dcb15c"/>'
    }
];

const lobbyFilter = { category: 'all', query: '' };

function initLobby() {
    document.getElementById('games-grid').innerHTML = LOBBY_GAMES.map((g, i) => `
        <button class="game-card" data-index="${i}" onclick="switchView('${g.view}')">
            <svg class="game-art" viewBox="0 0 160 110" preserveAspectRatio="xMidYMid slice" style="background:${g.color}" aria-hidden="true">${g.art}</svg>
            <span class="game-title">${g.title}</span>
            <span class="game-tag">${g.tag}</span>
        </button>
    `).join('');
    document.querySelectorAll('[data-count]').forEach(el => {
        const cat = el.dataset.count;
        el.textContent = LOBBY_GAMES.filter(g => cat === 'all' || g.cats.split(' ').includes(cat)).length;
    });
}

function applyLobbyFilter() {
    const { category, query } = lobbyFilter;
    let visible = 0;
    document.querySelectorAll('.game-card').forEach(card => {
        const g = LOBBY_GAMES[card.dataset.index];
        const show = (category === 'all' || g.cats.split(' ').includes(category))
            && (!query || `${g.title} ${g.words}`.toLowerCase().includes(query));
        card.hidden = !show;
        if (show) visible++;
    });
    document.getElementById('games-empty').hidden = visible > 0;
    document.querySelectorAll('[data-cat]').forEach(b => b.classList.toggle('active', b.dataset.cat === category));
}

function filterGames(category) {
    if (window.appState.currentView !== 'dashboard') switchView('dashboard');
    else window.soundSystem.click();
    lobbyFilter.category = category;
    lobbyFilter.query = '';
    document.getElementById('game-search-input').value = '';
    applyLobbyFilter();
}

function searchGames(text) {
    lobbyFilter.query = text.trim().toLowerCase();
    if (lobbyFilter.query) {
        lobbyFilter.category = 'all';
        if (window.appState.currentView !== 'dashboard') switchView('dashboard');
    }
    applyLobbyFilter();
}
