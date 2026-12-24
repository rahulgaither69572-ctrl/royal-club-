import type { Metadata } from 'next';
import { Mines } from '@/components/games/Mines';

export const metadata: Metadata = { title: 'Mines | Royal Club' };

export default function Page() { return <Mines />; }
