import type { Metadata } from 'next';
import { Scratch } from '@/components/games/Scratch';

export const metadata: Metadata = { title: 'Scratch & Win | Royal Club' };

export default function Page() { return <Scratch />; }
