export interface Card { id: string; suit: string; name: string; rank: number; points: number }
export const cardColor = (card: Card) => (card.suit === '♥' || card.suit === '♦' ? 'card-red' : 'card-black');

export function TableCard({ card }: { card: Card | null }) {
    if (!card) return <div className="tp-card-view card-back"><div className="card-pattern">♠</div></div>;
    const corner = <><span>{card.name}</span><span>{card.suit}</span></>;
    return (
        <div className={`tp-card-view card-front card-flipped ${cardColor(card)}`}>
            <div className="card-corner top-left">{corner}</div>
            <div className="card-center">{card.suit}</div>
            <div className="card-corner bottom-right">{corner}</div>
        </div>
    );
}

export const MiniCard = ({ card }: { card: Card | null }) => (
    <div className={`mini-card ${card ? cardColor(card) : 'card-black'}`}>{card ? <><span>{card.name}</span><span>{card.suit}</span></> : <span>–</span>}</div>
);
