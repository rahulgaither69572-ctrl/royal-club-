import type { Metadata } from 'next';
import { K3 } from '@/components/games/K3';

export const metadata: Metadata = { title: 'K3 Lotre | Royal Club' };

export default function Page() { return <K3 />; }
