import type { Metadata } from 'next';
import { WheelOut } from '@/components/games/WheelOut';

export const metadata: Metadata = { title: 'Wheel Out | Royal Club' };

export default function Page() { return <WheelOut />; }
