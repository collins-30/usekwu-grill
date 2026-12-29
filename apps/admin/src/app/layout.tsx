import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import { AuthProvider } from '@/lib/auth';
import './globals.css';

// Self-hosted by next/font at build time: the browser never contacts Google.
const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-jakarta',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Usekwu Grill Staff',
  description: 'Staff dashboard for Usekwu Grill',
  robots: { index: false, follow: false },
  icons: { icon: '/logo.png' },
};

export const viewport: Viewport = {
  themeColor: '#14302b',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={jakarta.variable}>
      <body className="font-sans">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
