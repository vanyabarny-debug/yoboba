'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { get_demo_user } from '@/lib/demo-auth';
import { get_location } from '@/lib/location';

const vid_key = 'yoboba:vid';
const sid_key = 'yoboba:sid';
const seen_key = 'yoboba:sid-at';

function read_id(storage: Storage, key: string) {
  const current = storage.getItem(key);
  if (current && /^[a-zA-Z0-9-]{8,80}$/.test(current)) return current;
  const next = crypto.randomUUID();
  storage.setItem(key, next);
  return next;
}

function session_id() {
  const now = Date.now();
  const previous = Number(sessionStorage.getItem(seen_key) || 0);
  if (!previous || now - previous > 30 * 60 * 1000) sessionStorage.removeItem(sid_key);
  sessionStorage.setItem(seen_key, String(now));
  return read_id(sessionStorage, sid_key);
}

function source_of() {
  const params = new URLSearchParams(window.location.search);
  const utm = (params.get('utm_source') || '').trim().toLowerCase();
  if (/^[a-z0-9._-]{2,32}$/.test(utm)) return utm;
  try {
    const host = new URL(document.referrer).hostname.replace(/^www\./, '');
    if (!host || host === window.location.hostname) return 'прямой';
    return host.slice(0, 40);
  } catch {
    return 'прямой';
  }
}

function send(kind: 'view' | 'ping', path: string) {
  const user = get_demo_user();
  if (user && (user.role === 'admin' || user.role === 'seller' || user.role === 'barista')) return;
  const city = (get_location()?.city || '').trim().toLowerCase();
  const body = JSON.stringify({
    vid: read_id(localStorage, vid_key),
    sid: session_id(),
    path,
    source: source_of(),
    device: window.matchMedia('(max-width: 1023px)').matches ? 'mobile' : 'desktop',
    city,
    signed_in: Boolean(user && user.role === 'user' && !user.is_guest),
    kind,
  });
  void fetch('/api/visit', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
    keepalive: true,
  }).catch(() => {});
}

/** считает визиты гостевого сайта. касса, админка и студия не пишутся */
export default function SiteVisitTracker() {
  const path = usePathname() || '/';
  const last_path = useRef('');
  const skipped = /^\/(admin|seller|barista|studio|manage)(\/|$)/.test(path);

  useEffect(() => {
    if (skipped) return;
    if (last_path.current !== path) {
      last_path.current = path;
      send('view', path);
    }
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') send('ping', path);
    }, 45_000);
    return () => window.clearInterval(timer);
  }, [path, skipped]);

  return null;
}
