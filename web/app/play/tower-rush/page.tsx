import type { Metadata } from 'next';
import { TowerRush } from '@/components/games/TowerRush';

export const metadata: Metadata = { title: 'Tower Rush | Royal Club' };

export default function Page() { return <TowerRush />; }
