import type { MetadataRoute } from 'next';
import { BRAND } from '@/lib/brand';

// 검색 로봇 안내: 공개 화면은 모두 열어 두고, 관리자·API 주소만 막는다.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/admin', '/api/'] }],
    sitemap: `${BRAND.url}/sitemap.xml`,
    host: BRAND.url,
  };
}
