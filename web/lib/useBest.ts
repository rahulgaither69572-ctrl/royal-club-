// Best score of a free game, kept in this browser only
import { useCallback, useEffect, useState } from 'react';

export function useBest(game: string) {
    const [best, setBest] = useState(0);
    const key = `gp_best_${game}`;
    useEffect(() => setBest(Number(localStorage.getItem(key)) || 0), [key]);
    const add = useCallback((score: number) => {
        if (score <= (Number(localStorage.getItem(key)) || 0)) return;
        localStorage.setItem(key, String(score));
        setBest(score);
    }, [key]);
    return [best, add] as const;
}
