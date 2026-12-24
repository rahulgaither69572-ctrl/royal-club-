import type { Metadata } from 'next';
import { CoinFlip } from '@/components/games/CoinFlip';

export const metadata: Metadata = { title: 'Coin Flip | Royal Club' };

export default function Page() { return <CoinFlip />; }
