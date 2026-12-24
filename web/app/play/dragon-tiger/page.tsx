import type { Metadata } from 'next';
import { DragonTiger } from '@/components/games/DragonTiger';

export const metadata: Metadata = { title: 'Dragon vs Tiger | Royal Club' };

export default function Page() { return <DragonTiger />; }
