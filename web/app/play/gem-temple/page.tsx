import type { Metadata } from 'next';
import { GemTemple } from '@/components/games/GemTemple';

export const metadata: Metadata = { title: 'Gem Temple | Royal Club' };

export default function Page() { return <GemTemple />; }
