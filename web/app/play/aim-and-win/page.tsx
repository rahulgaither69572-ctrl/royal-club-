import type { Metadata } from 'next';
import { AimAndWin } from '@/components/games/AimAndWin';

export const metadata: Metadata = { title: 'Aim & Win | Royal Club' };

export default function Page() { return <AimAndWin />; }
