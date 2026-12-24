// Drawings of the website: icons and the pictures of the games
import { memo } from 'react';
import { SvgXml } from 'react-native-svg';
import type { Game } from '../../web/lib/games';
import { SPRITE } from '../../web/lib/sprite';

const symbols = new Map([...SPRITE.matchAll(/<symbol id="([\w-]+)" viewBox="([\d ]+)">([\s\S]*?)<\/symbol>/g)].map(([whole, id, box, inside]) => [id, { whole, box, inside }]));

export const Icon = memo(({ name, color, size = 22 }: { name: string; color: string; size?: number }) => {
    const { box, inside } = symbols.get(`i-${name}`)!;
    return <SvgXml width={size} height={size} xml={`<svg viewBox="${box}" fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${inside}</svg>`} />;
});

// Some pictures use a drawing of the sprite, which has to be in the same SVG here
export const Picture = memo(({ game }: { game: Game }) => {
    const used = [...new Set([...game.art.matchAll(/href="#([\w-]+)"/g)].map(m => m[1]))].map(id => symbols.get(id)?.whole ?? '').join('');
    return <SvgXml width="100%" height="100%" xml={`<svg viewBox="0 0 160 110" preserveAspectRatio="xMidYMid slice"><defs>${used}</defs><rect width="160" height="110" fill="${game.color}"/>${game.art}</svg>`} />;
});
