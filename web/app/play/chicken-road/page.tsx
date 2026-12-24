import type { Metadata } from 'next';
import { ChickenRoad } from '@/components/games/ChickenRoad';

export const metadata: Metadata = { title: 'Chicken Road | Royal Club' };

export default function Page() { return <ChickenRoad />; }
