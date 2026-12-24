import type { ReactNode } from 'react';
import { Shell } from '@/components/Shell';

// Games without a page here are still in play.html
export default function Layout({ children }: { children: ReactNode }) { return <Shell game>{children}</Shell>; }
