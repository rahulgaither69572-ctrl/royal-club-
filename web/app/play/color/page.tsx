import type { Metadata } from 'next';
import { WinGo } from '@/components/games/NumberLotteries';

export const metadata: Metadata = { title: 'Win Go | Royal Club' };

export default function Page() { return <WinGo />; }
