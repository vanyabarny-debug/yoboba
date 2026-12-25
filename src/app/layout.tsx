import type { Metadata, Viewport } from 'next';
import { createElement } from 'react';
import { BRAND_NAME } from '@/lib/brand';
import { default_brand_fonts_stylesheet_href } from '@/lib/brand-font-catalog';
import { core_font_variable_classes } from '@/lib/brand-fonts-core';
import './globals.css';
import AuthBootstrap from '@/components/auth-bootstrap';
import BrandTheme from '@/components/brand-theme';
import PwaRegister from '@/components/pwa-register';
import AppSplash from '@/components/app-splash';
import PublishedHydrate from '@/components/published-hydrate';
import active_order_widget from '@/components/active-order-widget';
import HolidaySnow from '@/components/holiday-snow';
import SiteVisitTracker from '@/components/site-visit-tracker';
import CookieBanner from '@/components/cookie-banner';

export const metadata: Metadata = {
  title: `${BRAND_NAME} — bubble tea`,
  description: 'заказ к времени, баллы, сторис',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: BRAND_NAME,
  },
};

export const viewport: Viewport = {
  themeColor: '#f4f5f6',
  colorScheme: 'light',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
};

export const dynamic = 'force-dynamic';

export default function root_layout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const default_fonts_href = default_brand_fonts_stylesheet_href();

  return (
    <html lang="ru" className={`${core_font_variable_classes} h-full antialiased`}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {default_fonts_href ? (
          <link id="yoboba-brand-google-fonts" rel="stylesheet" href={default_fonts_href} />
        ) : null}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Montserrat+Alternates:wght@700;800;900&display=swap"
        />
      </head>
      <body className="min-h-full bg-page text-foreground font-sans">
        {createElement(PwaRegister)}
        {createElement(BrandTheme)}
        {createElement(PublishedHydrate)}
        {createElement(AuthBootstrap)}
        {createElement(AppSplash)}
        {children}
        {createElement(HolidaySnow)}
        {createElement(SiteVisitTracker)}
        {createElement(active_order_widget)}
        {createElement(CookieBanner)}
      </body>
    </html>
  );
}
