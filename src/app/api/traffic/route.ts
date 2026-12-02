import { NextResponse } from 'next/server';
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/server/supabaseAdmin';
import { clientIp, rateLimit } from '@/lib/server/security';

// 방문 기록: K-Market · Korea Tax Refund Service · K-Telecom 과 같은 Supabase 의 kmarket_traffic_logs 테이블에 적재한다.
// 대시보드(K-Market 관리자)에서 source_url 의 도메인으로 사이트를 구분해 보여준다.

const SITE = 'https://ktrs-life.vercel.app';
const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

export async function POST(req: Request) {
  // 같은 IP 에서 1분에 30번까지만 기록 (악의적인 도배 방지)
  if (!rateLimit(`traffic:${clientIp(req)}`, 30, 60_000)) {
    return NextResponse.json({ success: false }, { status: 429 });
  }

  const body = await req.json().catch(() => null);

  // 페이지별 동선 (어디서 몇 초 머물고 나갔나) — 방문 수에는 안 들어가는 별도 줄 (channel_key='journey', event='page'|'exit')
  // target = "초|스크롤%|몇 번째 화면|마지막 누른 버튼"  (개인 정보 없음)
  if (body && typeof body === 'object' && body.event === 'journey') {
    if (!isSupabaseConfigured()) return NextResponse.json({ success: false });
    const num = (v: unknown, lo: number, hi: number) => Math.min(Math.max(Math.round(Number(v) || 0), lo), hi);
    const click = String(body.click ?? '').replace(/[|\r\n]/g, ' ').trim().slice(0, 40);
    const path = typeof body.path === 'string' && body.path.startsWith('/') ? body.path.split(/[?#]/)[0] : '/';
    try {
      const { error } = await getSupabaseAdmin().from('kmarket_traffic_logs').insert([{
        channel_key: 'journey',
        channel_name: '페이지 체류',
        event: body.exit ? 'exit' : 'page',
        target: `${num(body.sec, 0, 7200)}|${num(body.scroll, 0, 100)}|${num(body.step, 1, 200)}|${click}`.slice(0, 200),
        visitor_id: str(body.visitorId, 100),
        source_url: (SITE + path).slice(0, 200),
        created_at: new Date().toISOString(),
      }]);
      if (error) console.warn('journey log failed:', error.message);
      return NextResponse.json({ success: !error });
    } catch (err) {
      console.warn('journey log exception:', err);
      return NextResponse.json({ success: false });
    }
  }

  if (!body || typeof body !== 'object' || typeof body.channelKey !== 'string') {
    return NextResponse.json({ success: false, error: 'Invalid payload' }, { status: 400 });
  }

  const sourceUrl = str(body.sourceUrl, 1000);

  // 개발 서버(localhost) 접속은 실제 방문이 아니므로 기록하지 않는다
  try {
    const host = sourceUrl ? new URL(sourceUrl).hostname : '';
    if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.localhost')) {
      return NextResponse.json({ success: true, skipped: 'local' });
    }
  } catch {
    // 주소 형식이 올바르지 않으면 그대로 기록
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ success: false });
  }

  const baseRow = {
    channel_key: str(body.channelKey, 40),
    channel_name: str(body.channelName, 100) ?? str(body.channelKey, 40),
    source_url: sourceUrl,
    utm_source: str(body.utmSource, 200),
    utm_medium: str(body.utmMedium, 200),
    utm_campaign: str(body.utmCampaign, 200),
    referrer: str(body.referrer, 1000),
    created_at: new Date().toISOString(),
  };

  // 국가: Vercel 이 접속 IP 로 알려 주는 2글자 코드 (IP 자체는 저장하지 않는다)
  const countryRaw = req.headers.get('x-vercel-ip-country');
  const country = countryRaw && /^[A-Za-z]{2}$/.test(countryRaw) ? countryRaw.toUpperCase() : null;

  // 이벤트: 일반 방문(기본) 또는 서비스로 넘어가는 클릭(exit)
  const isExit = body.event === 'exit';
  const target = isExit ? str(body.target, 20) : null;
  if (isExit && !target) {
    return NextResponse.json({ success: false, error: 'Invalid payload' }, { status: 400 });
  }

  try {
    const db = getSupabaseAdmin();
    const visitorId = str(body.visitorId, 100);
    let { error } = await db
      .from('kmarket_traffic_logs')
      .insert([{ ...baseRow, visitor_id: visitorId, country, event: isExit ? 'exit' : 'visit', target }]);

    // 국가·이벤트 컬럼이 아직 없는 DB: 일반 방문은 그 컬럼 없이 기록하고, 서비스 이동 클릭은 방문 수가 부풀지 않도록 기록하지 않는다
    if (error && /country|event|target/i.test(error.message || '')) {
      if (isExit) return NextResponse.json({ success: false, skipped: 'migration' });
      ({ error } = await db.from('kmarket_traffic_logs').insert([{ ...baseRow, visitor_id: visitorId }]));
    }

    // visitor_id 컬럼도 아직 없는 DB 라면 ID 없이 다시 기록
    if (error && /visitor_id/i.test(error.message || '')) {
      ({ error } = await db.from('kmarket_traffic_logs').insert([baseRow]));
    }

    if (error) {
      console.warn('traffic log failed:', error.message);
      return NextResponse.json({ success: false });
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    console.warn('traffic log exception:', err);
    return NextResponse.json({ success: false });
  }
}
