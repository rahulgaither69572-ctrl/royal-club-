import type { Metadata } from 'next';
import { Aviator } from '@/components/games/Crash';

export const metadata: Metadata = { title: 'Aviator | Royal Club' };

export default function Page() { return <Aviator />; }
