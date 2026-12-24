import type { Metadata } from 'next';
import { SkyBuilder } from '@/components/games/SkyBuilder';

export const metadata: Metadata = { title: 'Sky Builder | Royal Club' };

export default function Page() { return <SkyBuilder />; }
