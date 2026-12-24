import type { Metadata } from 'next';
import { AdminApp } from '@/components/admin/AdminApp';
import './admin.css';

export const metadata: Metadata = { title: 'Royal Club Admin', description: null, robots: { index: false } };

export default function Page() { return <AdminApp />; }
