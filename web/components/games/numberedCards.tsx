// Cards that the server sends as 0 to 51: suit * 13 + rank
import type { ReactNode } from 'react';

const name = (card: number) => 'A 2 3 4 5 6 7 8 9 10 J Q K'.split(' ')[card % 13];
const suit = (card: number) => '♠♥♣♦'[Math.floor(card / 13)];
export const cardText = (card: number) => name(card) + suit(card);
const color = (card: number) => (Math.floor(card / 13) % 2 ? 'card-red' : 'card-black');

export function BigCard({ card, back, flip = false }: { card: number | null; back: ReactNode; flip?: boolean }) {
    if (card === null) return <div className="game-card-view card-back"><div className="card-pattern">{back}</div></div>;
    const corner = <><span>{name(card)}</span><span>{suit(card)}</span></>;
    return (
        <div key={card} className={`game-card-view card-front ${color(card)} ${flip ? 'card-flipped' : ''}`}>
            <div className="card-corner top-left">{corner}</div>
            <div className="card-center">{suit(card)}</div>
            <div className="card-corner bottom-right">{corner}</div>
        </div>
    );
}
export const SmallCard = ({ card, look }: { card: number; look: string }) => <div className={`mini-card ${color(card)} ${look}`}><span>{name(card)}</span><span>{suit(card)}</span></div>;
