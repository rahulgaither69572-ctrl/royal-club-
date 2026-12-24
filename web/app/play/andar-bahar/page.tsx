import type { Metadata } from 'next';
import { AndarBahar } from '@/components/games/AndarBahar';

export const metadata: Metadata = { title: 'Andar Bahar | Royal Club' };

export default function Page() { return <AndarBahar />; }
