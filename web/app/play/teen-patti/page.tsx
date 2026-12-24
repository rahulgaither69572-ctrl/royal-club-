import type { Metadata } from 'next';
import { TeenPatti } from '@/components/games/TeenPatti';

export const metadata: Metadata = { title: '3 Patti | Royal Club' };

export default function Page() { return <TeenPatti />; }
