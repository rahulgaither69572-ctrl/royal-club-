import type { Metadata } from 'next';
import { FortuneGems } from '@/components/games/FortuneGems';

export const metadata: Metadata = { title: 'Fortune Gems | Royal Club' };

export default function Page() { return <FortuneGems />; }
