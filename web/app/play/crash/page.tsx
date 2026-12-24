import type { Metadata } from 'next';
import { Crash } from '@/components/games/Crash';

export const metadata: Metadata = { title: 'Crash | Royal Club' };

export default function Page() { return <Crash />; }
