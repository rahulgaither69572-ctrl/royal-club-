import type { Metadata } from 'next';
import { TappyBird } from '@/components/games/TappyBird';

export const metadata: Metadata = { title: 'Tappy Bird | Royal Club' };

export default function Page() { return <TappyBird />; }
