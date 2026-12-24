import type { Metadata } from 'next';
import { Limbo } from '@/components/games/Limbo';

export const metadata: Metadata = { title: 'Limbo | Royal Club' };

export default function Page() { return <Limbo />; }
