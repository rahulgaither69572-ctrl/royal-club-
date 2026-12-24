import type { Metadata } from 'next';
import { FiveD } from '@/components/games/FiveD';

export const metadata: Metadata = { title: '5D Lotre | Royal Club' };

export default function Page() { return <FiveD />; }
