import type { Metadata } from 'next';
import { BRAND_NAME } from '@/components/branding/brandConstants';
import { ThemeProvider } from '@/theme';
import { AuthProvider } from '@/auth/AuthProvider';
import { THEME_BOOTSTRAP_SCRIPT } from '@/theme/themeScript';
import { THEME_BROWSER_COLORS } from '@/theme/themeModel';
import { bungee, spaceGrotesk } from './fonts';
import 'nes.css/css/nes.min.css';
import '@/styles/motion.css';
import '@/styles/themes.css';
import './globals.css';
import '@/styles/friends.css';
import '@/styles/auth.css';
import '@/styles/realtime.css';
import '@/styles/typography.css';
import '@/styles/ai.css';
import '@/styles/voice-rooms.css';
import '@/styles/direct-calls.css';
import '@/styles/afterlife.css';
import '@/styles/afterlife-auth.css';
import '@/styles/afterlife-v3.css';
import '@/styles/afterlife-ambient.css';
import '@/styles/brand.css';

export const metadata: Metadata = {
  applicationName: 'SecuBuzz',
  title: 'SecuBuzz',
  description:
    'SecuBuzz — a secure, retro-modern messenger: direct and group chats, encrypted files, productivity AI and voice/video calls.',
  keywords: [
    'SecuBuzz',
    'messenger',
    'browser encryption',
    'encryption',
    'secure messenger',
    'retro',
    'security',
    'devops',
  ],
  authors: [{ name: 'SecuBuzz Contributors' }],
  creator: BRAND_NAME,
  icons: {
    icon: [
      { url: '/branding/favicon.ico?v=ghost1', type: 'image/x-icon', sizes: '16x16 32x32 48x48' },
      { url: '/branding/favicon-32.png?v=ghost1', type: 'image/png', sizes: '32x32' },
      { url: '/branding/favicon-16.png?v=ghost1', type: 'image/png', sizes: '16x16' },
    ],
    shortcut: '/branding/favicon.ico?v=ghost1',
    apple: { url: '/branding/apple-touch-icon.png?v=ghost1', type: 'image/png', sizes: '180x180' },
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: 'https://securebuzz.local',
    title: 'SecuBuzz — Secure Retro Messenger',
    description: 'A retro-modern, encrypted messenger with the SecuBuzz Ambient design.',
    siteName: BRAND_NAME,
  },
  twitter: {
    card: 'summary_large_image',
    title: 'SecuBuzz — Secure Retro Messenger',
    description: 'An encrypted, retro-modern messenger with ambient design.',
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: THEME_BROWSER_COLORS.light,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    // The head bootstrap sets only this element's data-theme and color-scheme
    // before hydration. Component markup retains normal hydration checks.
    <html lang="en" className={`${bungee.variable} ${spaceGrotesk.variable}`} suppressHydrationWarning>
      <head>
        <script id="secubuzz-theme-init" dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SCRIPT }} />
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
      </head>
      <body>
        <ThemeProvider><AuthProvider>{children}</AuthProvider></ThemeProvider>
      </body>
    </html>
  );
}


