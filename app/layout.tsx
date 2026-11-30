import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Room Booking · Zenex Foundation',
  description: 'Book boardrooms and meeting rooms',
};

// Applies a saved light/dark choice before first paint so the page never flashes
// the wrong theme. With no saved choice, CSS follows the system setting.
const themeScript = `try{var t=localStorage.getItem('theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
