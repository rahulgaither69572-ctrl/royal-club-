import type { Metadata } from 'next';
import { Balloon } from '@/components/games/Balloon';

export const metadata: Metadata = { title: 'Balloon Mania | Royal Club' };

export default function Page() { return <Balloon />; }
