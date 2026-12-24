import type { Metadata } from 'next';
import { Dice } from '@/components/games/Dice';

export const metadata: Metadata = { title: 'Dice | Royal Club' };

export default function Page() { return <Dice />; }
