import type { Metadata } from 'next';
import { Rummy } from '@/components/games/Rummy';

export const metadata: Metadata = { title: 'Indian Rummy | Royal Club' };

export default function Page() { return <Rummy />; }
