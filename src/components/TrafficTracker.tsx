'use client';

import { useEffect } from 'react';
import { getVisitorId } from '@/lib/visitor';
import { SERVICES } from '@/lib/services';

// 방문 추적: 접속할 때 유입 채널(광고 태그·이전 주소)을 판별해 /api/traffic 으로 한 번 보낸다.
// 채널 이름(key)은 K-Market 관리자 대시보드의 채널과 같아야 합니다.

const SESSION_KEY = 'hub_last_visit_session';
const CHANNEL_KEY = 'hub_visit_channel';
const SESSION_GAP_MS = 10 * 60 * 1000; // 같은 탭에서 10분 안의 재방문은 다시 세지 않음

type Channel = { key: string; name: string };

// utm_source 에서 찾을 단어. 짧은 약어(tt, fb ...)는 단어가 정확히 같을 때만 인정한다
const UTM_RULES: { key: string; name: string; text?: string[]; word?: string[] }[] = [
  { key: 'tiktok', name: '틱톡 (TikTok Shorts/바이럴)', text: ['tiktok'], word: ['tt'] },
  { key: 'facebook', name: '페이스북 (외국인 커뮤니티 그룹)', text: ['facebook', 'meta'], word: ['fb'] },
  { key: 'zalo', name: '잘로 (Zalo 베트남 메신저)', text: ['zalo'] },
  { key: 'line', name: '라인 (LINE 태국/동남아 채널)', text: ['line'] },
  { key: 'telegram', name: '텔레그램 (Telegram 우즈벡/러시아어)', text: ['telegram'], word: ['tg'] },
  { key: 'wechat', name: '위챗 (WeChat 동포 네트워크)', text: ['wechat'], word: ['wx'] },
  { key: 'youtube', name: '유튜브 (YouTube 한국생활 쇼츠)', text: ['youtube'], word: ['yt'] },
  { key: 'threads', name: '스레드 (Threads)', text: ['threads'] },
  { key: 'instagram', name: '인스타그램 (Instagram 릴스)', text: ['instagram', 'insta'], word: ['ig'] },
  { key: 'offline_qr', name: '기숙사/쉼터 QR코드 오프라인', text: ['qr', 'dormitory', 'shelter'] },
  { key: 'kakaotalk', name: '카카오톡 (오픈채팅/알림톡)', text: ['kakao', 'talk'] },
  { key: 'google', name: '구글 (Google 다국어 검색)', text: ['google', 'adwords'], word: ['gads'] },
  { key: 'naver', name: '네이버 (블로그/카페)', text: ['naver'] },
  { key: 'eps_gov', name: '고용노동부 EPS 게시판', text: ['eps', 'gov', 'hikorea'] },
  { key: 'referral', name: '지인 초대 (친구추천 링크)', text: ['invite', 'friend', 'referral'] },
];

// 이전 주소(referrer)의 도메인으로 판별
const REFERRER_RULES: { key: string; name: string; hosts: string[] }[] = [
  { key: 'tiktok', name: '틱톡 (TikTok Shorts/바이럴)', hosts: ['tiktok.com'] },
  { key: 'facebook', name: '페이스북 (외국인 커뮤니티 그룹)', hosts: ['facebook.com', 'fb.com', 'fb.me'] },
  { key: 'zalo', name: '잘로 (Zalo 베트남 메신저)', hosts: ['zalo.me'] },
  { key: 'line', name: '라인 (LINE 태국/동남아 채널)', hosts: ['line.me'] },
  { key: 'telegram', name: '텔레그램 (Telegram 우즈벡/러시아어)', hosts: ['t.me', 'telegram.org'] },
  { key: 'threads', name: '스레드 (Threads)', hosts: ['threads.com', 'threads.net'] },
  { key: 'instagram', name: '인스타그램 (Instagram 릴스)', hosts: ['instagram.com'] },
  { key: 'youtube', name: '유튜브 (YouTube 한국생활 쇼츠)', hosts: ['youtube.com', 'youtu.be'] },
  { key: 'google', name: '구글 (Google 다국어 검색)', hosts: ['google.com', 'google.co.kr'] },
  { key: 'naver', name: '네이버 (블로그/카페)', hosts: ['naver.com'] },
  { key: 'eps_gov', name: '고용노동부 EPS 게시판', hosts: ['eps.go.kr', 'hikorea.go.kr', 'moel.go.kr'] },
];

const DIRECT: Channel = { key: 'direct', name: '직접 방문 (Direct / 북마크)' };

function detectChannel(params: URLSearchParams, utmSource: string, referrer: string): Channel {
  const tokens = utmSource.split(/[^a-z0-9]+/).filter(Boolean);

  for (const r of UTM_RULES) {
    if (r.text?.some((t) => utmSource.includes(t)) || r.word?.some((w) => tokens.includes(w))) {
      return { key: r.key, name: r.name };
    }
  }

  // UTM 이 없을 때: 광고 클릭 ID 로 식별
  if (!utmSource) {
    if (params.has('ttclid')) return { key: 'tiktok', name: UTM_RULES[0].name };
    if (params.has('fbclid')) return { key: 'facebook', name: UTM_RULES[1].name };
    if (params.has('gclid')) return { key: 'google', name: UTM_RULES.find((r) => r.key === 'google')!.name };
  }

  if (!utmSource || referrer) {
    let host = '';
    try {
      host = referrer ? new URL(referrer).hostname.toLowerCase() : '';
    } catch {
      host = '';
    }
    if (host) {
      const hit = REFERRER_RULES.find((r) => r.hosts.some((h) => host === h || host.endsWith('.' + h)));
      if (hit) return { key: hit.key, name: hit.name };
      // 허브 안에서 언어만 바꿔 이동한 경우는 외부 유입이 아님
      if (host === window.location.hostname) return DIRECT;
      return { key: 'other', name: '기타 타사이트 유입' };
    }
  }

  return DIRECT;
}

/** 서비스 주소(origin) → 서비스 id. 허브에서 이 주소로 나가는 링크 클릭을 "서비스 이동"으로 기록한다 */
const EXIT_TARGETS = SERVICES.map((s) => ({ id: s.id, origin: new URL(s.url).origin }));

function readChannel(): Channel {
  try {
    const raw = sessionStorage.getItem(CHANNEL_KEY);
    if (raw) return JSON.parse(raw) as Channel;
  } catch {
    // 저장소를 못 쓰면 직접 방문으로 취급
  }
  return DIRECT;
}

// 페이지별 동선 — 화면(주소)마다 '보이는 동안 머문 초·가장 깊이 내린 %·마지막으로 누른 버튼'을 재서,
// 다른 화면으로 넘어갈 때(exit=false) 또는 탭을 닫거나 내릴 때(exit=true) 한 번 /api/traffic 으로 보낸다 (event:'journey')
// 입력칸에 적은 내용은 절대 보내지 않는다 — 버튼·링크 글자(40자) 또는 aria-label, 없으면 태그 이름만
function clickLabel(el: Element | null): string {
  const t = (el?.closest?.('button, a, [role=button], summary, label') as HTMLElement | null) || (el as HTMLElement | null);
  if (!t || !t.tagName) return '';
  const tag = t.tagName.toLowerCase();
  const aria = t.getAttribute('aria-label')?.trim() || '';
  if (['input', 'textarea', 'select'].includes(tag) || t.isContentEditable) return (aria || tag).slice(0, 40);
  const text = (t.innerText || t.textContent || '').replace(/\s+/g, ' ').trim();
  return (text || aria || tag).slice(0, 40);
}

let journeyStarted = false;
function startJourney() {
  try {
    if (journeyStarted || navigator.webdriver || window.self !== window.top) return;
    const h = window.location.hostname;
    if (h === 'localhost' || h === '127.0.0.1' || h.endsWith('.localhost')) return;
  } catch {
    return;
  }
  journeyStarted = true;
  const visible = () => document.visibilityState === 'visible';
  const lastExit: Record<string, number> = {};
  let step = 0, path = '', sec = 0, scroll = 0, click = '', tick: number | null = null, sent = false, startedAt = 0;
  const accrue = () => {
    if (tick != null) sec += (Date.now() - tick) / 1000;
    tick = visible() ? Date.now() : null;
  };
  const measure = () => {
    const d = document.documentElement;
    const max = Math.max(d.scrollHeight, document.body?.scrollHeight || 0) - window.innerHeight;
    const p = max <= 0 ? 100 : Math.round((window.scrollY / max) * 100);
    scroll = Math.max(scroll, Math.min(100, Math.max(0, p)));
  };
  const start = () => {
    step += 1; path = window.location.pathname; sec = 0; scroll = 0; click = ''; sent = false;
    startedAt = Date.now(); tick = visible() ? Date.now() : null;
    measure();
  };
  const send = (exit: boolean) => {
    if (sent || /^(\/[a-z-]+)?\/admin(\/|$)/i.test(path)) return; // 관리자 화면(/admin, /ko/admin)은 빼고
    accrue();
    if (exit) {
      if (Date.now() - (lastExit[path] || 0) < 30000) return;
      lastExit[path] = Date.now();
    }
    sent = true;
    const data = JSON.stringify({ event: 'journey', visitorId: getVisitorId(), path, sec: Math.round(sec), scroll, click, step, exit });
    try {
      const ok = navigator.sendBeacon?.('/api/traffic', new Blob([data], { type: 'application/json' }));
      if (!ok) fetch('/api/traffic', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: data, keepalive: true }).catch(() => {});
    } catch {
      // 기록 실패는 화면에 영향 없음
    }
  };
  const changed = () => {
    if (window.location.pathname !== path) { send(false); start(); }
  };
  for (const m of ['pushState', 'replaceState'] as const) {
    const orig = history[m];
    history[m] = function (this: History, ...a: Parameters<History['pushState']>) {
      const r = orig.apply(this, a);
      // 들어오자마자 주소만 정리하는 replaceState(언어 맞추기 등)는 같은 화면으로 본다
      if (m === 'replaceState' && Date.now() - startedAt < 1500) path = window.location.pathname;
      else changed();
      return r;
    };
  }
  window.addEventListener('popstate', changed);
  window.addEventListener('scroll', measure, { passive: true });
  window.addEventListener('click', (e) => { click = clickLabel(e.target as Element | null); }, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!visible()) send(true);
    else if (sent) { sent = false; sec = 0; click = ''; tick = Date.now(); } // 다시 돌아오면 같은 화면을 이어서 잰다
    else accrue();
  });
  window.addEventListener('pagehide', () => send(true));
  // 중간 기록 (2026-12-02): 앱 안 브라우저(유튜브·페이스북)는 닫힐 때 나가는 신호를 거의 안 보낸다 →
  // 보고 있는 동안 5·15·30·60·120·240초에 지금까지를 보낸다 (대시보드는 같은 사람·같은 페이지 중 가장 긴 줄만 센다)
  const beats = [5, 15, 30, 60, 120, 240];
  let beatKey = '';
  let beatIdx = 0;
  window.setInterval(() => {
    if (!visible() || sent || /^(\/[a-z-]+)?\/admin(\/|$)/i.test(path)) return;
    if (beatKey !== `${step}:${path}`) { beatKey = `${step}:${path}`; beatIdx = 0; }
    accrue();
    if (beatIdx >= beats.length || sec < beats[beatIdx]) return;
    beatIdx += 1;
    const data = JSON.stringify({ event: 'journey', visitorId: getVisitorId(), path, sec: Math.round(sec), scroll, click, step, exit: false });
    try {
      const ok = navigator.sendBeacon?.('/api/traffic', new Blob([data], { type: 'application/json' }));
      if (!ok) fetch('/api/traffic', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: data, keepalive: true }).catch(() => {});
    } catch {
      // 기록 실패는 화면에 영향 없음
    }
  }, 1000);
  start();
}

export default function TrafficTracker() {
  useEffect(() => {
    startJourney();
  }, []);

  // 서비스(마켓·세금환급·텔레콤)로 나가는 링크 클릭 기록: 어느 유입 채널에서 어느 서비스로 넘어갔는지 본다
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a) return;
      let origin = '';
      try {
        origin = new URL(a.href).origin;
      } catch {
        return;
      }
      const hit = EXIT_TARGETS.find((t) => t.origin === origin);
      if (!hit) return;
      const channel = readChannel();
      const data = JSON.stringify({
        event: 'exit',
        target: hit.id,
        channelKey: channel.key,
        channelName: channel.name,
        sourceUrl: window.location.href,
        visitorId: getVisitorId(),
      });
      // 페이지를 떠나는 순간에도 전송되도록 sendBeacon 우선
      const ok = navigator.sendBeacon?.('/api/traffic', new Blob([data], { type: 'application/json' }));
      if (!ok) fetch('/api/traffic', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: data, keepalive: true }).catch(() => {});
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  useEffect(() => {
    // 관리자 페이지 접속은 방문 통계에 넣지 않는다
    if (window.location.pathname.startsWith('/admin')) return;

    const params = new URLSearchParams(window.location.search);
    const utmSource = (params.get('utm_source') || params.get('source') || params.get('ref') || '').toLowerCase();
    const referrer = document.referrer ? document.referrer.toLowerCase() : '';

    try {
      const last = sessionStorage.getItem(SESSION_KEY);
      const now = Date.now();
      if (last && now - parseInt(last, 10) < SESSION_GAP_MS) return;
      sessionStorage.setItem(SESSION_KEY, String(now));
    } catch {
      // 저장소를 못 쓰면 매번 기록 (드물게 중복될 수 있음)
    }

    const channel = detectChannel(params, utmSource, referrer);
    try {
      sessionStorage.setItem(CHANNEL_KEY, JSON.stringify(channel));
    } catch {
      // 무시
    }

    fetch('/api/traffic', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channelKey: channel.key,
        channelName: channel.name,
        sourceUrl: window.location.href,
        utmSource: utmSource || undefined,
        utmMedium: params.get('utm_medium') || undefined,
        utmCampaign: params.get('utm_campaign') || undefined,
        referrer: referrer || undefined,
        visitorId: getVisitorId(),
      }),
      keepalive: true,
    }).catch(() => {
      // 오프라인이거나 실패해도 사용자 화면에는 영향 없음
    });
  }, []);

  return null;
}
