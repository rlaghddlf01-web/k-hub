import type { MetadataRoute } from 'next';
import { BRAND } from '@/lib/brand';
import { LANG_CODES, hubPath } from '@/lib/langs';

// 사이트맵: 17개 언어 화면을 각각 올리고, 서로가 같은 내용의 다른 언어판이라는 것(alternates)을 검색엔진에 알린다.
export default function sitemap(): MetadataRoute.Sitemap {
  const languages = Object.fromEntries(LANG_CODES.map((code) => [code, `${BRAND.url}${hubPath(code)}`]));
  const lastModified = new Date();
  return LANG_CODES.map((code) => ({
    url: `${BRAND.url}${hubPath(code)}`,
    lastModified,
    changeFrequency: 'weekly' as const,
    priority: code === 'ko' ? 1 : 0.8,
    alternates: { languages },
  }));
}
