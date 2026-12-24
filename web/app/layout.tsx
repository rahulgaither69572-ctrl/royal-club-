import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

const ICON = "data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 24%22><rect width=%2224%22 height=%2224%22 rx=%225%22 fill=%22%23171b1f%22/><path d=%22M4.5 8.5l4 3.5L12 6l3.5 6 4-3.5L18 17.5H6Z%22 fill=%22%23dcb15c%22/></svg>";

export const metadata: Metadata = {
    title: 'Royal Club | Card, crash and lottery games with demo chips',
    description: 'Royal Club: 24 card, crash, lottery and arcade games played with free demo chips.',
    icons: ICON
};
export const viewport: Viewport = { themeColor: '#101316' };

// style.css is shared with the game screens (play.html), so it stays outside of this app
export default function RootLayout({ children }: { children: ReactNode }) {
    return (
        <html lang="en">
            <body>
                <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600;700;800&display=swap" precedence="default" />
                <link rel="stylesheet" href="/style.css" precedence="default" />
                {children}
            </body>
        </html>
    );
}
