import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import '../globals.css';
import TrafficTracker from '@/components/TrafficTracker';
import { BRAND } from '@/lib/brand';
import { COMPANY } from '@/lib/company';
import { COPY } from '@/lib/copy';
import { LANG_CODES, hubPath, isLang, isRtl } from '@/lib/langs';

export function generateStaticParams() {
  return LANG_CODES.map((lang) => ({ lang }));
}

export const viewport: Viewport = {
  themeColor: '#4c2bd8',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  if (!isLang(lang)) return {};
  const copy = COPY[lang];
  const languages = Object.fromEntries(LANG_CODES.map((code) => [code, `${BRAND.url}${hubPath(code)}`]));
  return {
    metadataBase: new URL(BRAND.url),
    title: `${BRAND.name} | ${copy.tagline}`,
    description: copy.sub,
    alternates: { canonical: `${BRAND.url}${hubPath(lang)}`, languages: { ...languages, 'x-default': `${BRAND.url}/en` } },
    openGraph: {
      title: `${BRAND.name} | ${copy.tagline}`,
      description: copy.sub,
      type: 'website',
      url: `${BRAND.url}${hubPath(lang)}`,
      siteName: `${BRAND.name} ${BRAND.sub}`,
      locale: lang,
      images: [{ url: `${BRAND.url}/og.png`, width: 1200, height: 630, alt: `${BRAND.name} ${BRAND.sub}` }],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${BRAND.name} | ${copy.tagline}`,
      description: copy.sub,
      images: [`${BRAND.url}/og.png`],
    },
    // 검색 등록 소유확인: 구글 서치콘솔·네이버 서치어드바이저에서 받은 코드를 Vercel 환경변수에 넣으면 자동으로 들어간다
    verification: {
      ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION ? { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } : {}),
      ...(process.env.NEXT_PUBLIC_NAVER_SITE_VERIFICATION
        ? { other: { 'naver-site-verification': process.env.NEXT_PUBLIC_NAVER_SITE_VERIFICATION } }
        : {}),
    },
  };
}

export default async function RootLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();

  return (
    <html lang={lang} dir={isRtl(lang) ? 'rtl' : 'ltr'}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600;700&display=swap"
        />
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard/dist/web/static/pretendard.css"
        />
      </head>
      <body>
        {/* 검색엔진용 구조화 데이터: 사이트와 운영 회사 정보 */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@graph': [
                {
                  '@type': 'WebSite',
                  '@id': `${BRAND.url}/#website`,
                  url: `${BRAND.url}${hubPath(lang)}`,
                  name: `${BRAND.name} ${BRAND.sub}`,
                  alternateName: ['KTRS HUB', 'KTRS 허브', '케이티알에스 허브'],
                  inLanguage: lang,
                  publisher: { '@id': `${BRAND.url}/#org` },
                },
                {
                  '@type': 'Organization',
                  '@id': `${BRAND.url}/#org`,
                  name: BRAND.name,
                  legalName: COMPANY.name,
                  url: BRAND.url,
                  logo: `${BRAND.url}/brand/icon.png`,
                  email: COMPANY.email,
                  address: { '@type': 'PostalAddress', streetAddress: COMPANY.address, addressCountry: 'KR' },
                },
              ],
            }),
          }}
        />
        {children}
        <TrafficTracker />
      </body>
    </html>
  );
}
