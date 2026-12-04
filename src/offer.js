// An Offer is the set of Slots (plus optional expiry and lesson details) encoded into a URL-safe string.
//
//   v1[.e<base36 epoch minutes>].<YYYYMMDD>-<minuteOfDay>_<start>~<end>~<step>_...[.<YYYYMMDD>-...]
//   v2 adds, before the day groups:  n<teacher name, base64url of UTF-8>  l<lesson minutes>  m<max picks>
//                                    z<teacher's time zone, base64url of UTF-8, e.g. Asia/Hebron>
//                                    t<lesson title>  d<lesson description, may have line breaks>  (both base64url, both optional)
//
// v1 is still what clinic offers use (no lesson fields), so those links never change.
// No localized text is stored in an Offer, only the teacher's own typed name in v2.
import { parseSlot, toMinutes, fromMinutes, isFuture } from './slots.js';

export const MAX_NAME_LENGTH = 40;
export const MAX_TITLE_LENGTH = 50;
export const MAX_DESCRIPTION_LENGTH = 200;

/**
 * The teacher's name is typed by a person and shown to students, so it is cleaned: control characters,
 * zero-width and bidi-override characters are removed, spaces collapsed, and the length capped.
 */
export function cleanName(name) {
  const cleaned = String(name ?? '')
    .replace(/[\u0000-\u001F\u007F-\u009F​-‏‪-‮⁦-⁩﻿]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(cleaned).slice(0, MAX_NAME_LENGTH).join('').trim();
}

/**
 * Free text typed by the teacher (lesson title, description): invisible and bidi-override characters are removed,
 * the length is capped, and line breaks are kept only when `multiline` (at most 4 lines, no blank-line runs).
 */
export function cleanText(text, max, { multiline = false } = {}) {
  let s = String(text ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '');
  s = multiline
    ? s.split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).filter(Boolean).slice(0, 4).join('\n')
    : s.replace(/\s+/g, ' ').trim();
  return Array.from(s).slice(0, max).join('').trim();
}

function b64urlEncode(text) {
  let bin = '';
  new TextEncoder().encode(text).forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function b64urlDecode(text) {
  try {
    const b64 = text.replaceAll('-', '+').replaceAll('_', '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
}

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

function isUsableZone(zone) {
  try { new Intl.DateTimeFormat('en', { timeZone: zone }); return true; } catch { return false; }
}

export function encodeOffer(slots, { expiresAt, teacher, length, maxPicks, timeZone, title, description } = {}) {
  const groups = new Map();
  for (const s of [...new Set(slots)].sort()) {
    const p = parseSlot(s);
    if (!p) continue;
    const key = p.date.replaceAll('-', '');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(toMinutes(p.time));
  }
  // Regular runs (same step, 4+ times) are written as start~end~step to keep links short.
  const pack = (mins) => {
    const out = [];
    for (let i = 0; i < mins.length;) {
      const step = mins[i + 1] - mins[i];
      let j = i + 1;
      while (step > 0 && j + 1 < mins.length && mins[j + 1] - mins[j] === step) j++;
      if (step > 0 && j - i + 1 >= 4) { out.push(`${mins[i]}~${mins[j]}~${step}`); i = j + 1; } else { out.push(String(mins[i])); i++; }
    }
    return out.join('_');
  };
  const lesson = teacher !== undefined || length !== undefined || maxPicks !== undefined || timeZone !== undefined || title !== undefined || description !== undefined;
  const parts = [lesson ? 'v2' : 'v1'];
  if (expiresAt instanceof Date && !Number.isNaN(expiresAt.getTime())) {
    parts.push('e' + Math.floor(expiresAt.getTime() / 60000).toString(36));
  }
  if (lesson) {
    const name = cleanName(teacher);
    if (name) parts.push('n' + b64urlEncode(name));
    if (Number.isInteger(length) && length >= 5 && length <= 240) parts.push('l' + length);
    if (Number.isInteger(maxPicks) && maxPicks >= 1 && maxPicks <= 9) parts.push('m' + maxPicks);
    if (typeof timeZone === 'string' && timeZone.length <= 64 && isUsableZone(timeZone)) parts.push('z' + b64urlEncode(timeZone));
    const t = cleanText(title, MAX_TITLE_LENGTH);
    if (t) parts.push('t' + b64urlEncode(t));
    const d = cleanText(description, MAX_DESCRIPTION_LENGTH, { multiline: true });
    if (d) parts.push('d' + b64urlEncode(d));
  }
  for (const [key, mins] of groups) parts.push(`${key}-${pack(mins)}`);
  return parts.join('.');
}

/**
 * Returns { slots, expiresAt, expired, teacher, length, maxPicks, timeZone, title, description } or null if the string is not a valid Offer.
 * `teacher`, `length`, `maxPicks` and `timeZone` are null for v1 offers (and `timeZone` for v2 offers without one).
 * "Is it still in the future?" is judged in the offer's own time zone when it has one, else in `timeZone` (the viewer's). Past Slots are dropped. The Offer is expired when
 * its explicit expiry has passed or when no future Slot remains (i.e. the last Slot has passed).
 */
export function decodeOffer(str, now, timeZone) {
  if (typeof str !== 'string' || str.length > 4000) return null;
  const parts = str.split('.');
  const version = parts[0];
  if (version !== 'v1' && version !== 'v2') return null;
  let expiresAt = null;
  let teacher = null;
  let length = null;
  let maxPicks = null;
  let offerZone = null;
  let title = null;
  let description = null;
  const slots = [];
  for (const part of parts.slice(1)) {
    if (part.startsWith('e')) {
      if (!/^e[0-9a-z]{1,10}$/.test(part)) return null;
      expiresAt = new Date(parseInt(part.slice(1), 36) * 60000);
      continue;
    }
    if (version === 'v2' && /^[nlmztd]/.test(part)) {
      const kind = part[0];
      if (kind === 'n') {
        if (!/^n[A-Za-z0-9_-]{1,220}$/.test(part)) return null;
        const name = b64urlDecode(part.slice(1));
        if (name === null) return null;
        teacher = cleanName(name) || null;
      } else if (kind === 'l') {
        if (!/^l\d{1,3}$/.test(part)) return null;
        length = clamp(Number(part.slice(1)), 5, 240);
      } else if (kind === 't' || kind === 'd') {
        if (!/^[td][A-Za-z0-9_-]{1,1000}$/.test(part)) return null;
        const text = b64urlDecode(part.slice(1));
        if (text === null) return null;
        if (kind === 't') title = cleanText(text, MAX_TITLE_LENGTH) || null;
        else description = cleanText(text, MAX_DESCRIPTION_LENGTH, { multiline: true }) || null;
      } else if (kind === 'z') {
        if (!/^z[A-Za-z0-9_-]{1,100}$/.test(part)) return null;
        const zone = b64urlDecode(part.slice(1));
        if (zone === null) return null;
        offerZone = zone.length <= 64 && isUsableZone(zone) ? zone : null; // an unknown zone is ignored, not fatal
      } else {
        if (!/^m\d$/.test(part)) return null;
        maxPicks = clamp(Number(part.slice(1)), 1, 9);
      }
      continue;
    }
    const m = /^(\d{4})(\d{2})(\d{2})-(\d{1,4}(?:~\d{1,4}~\d{1,3})?(?:_\d{1,4}(?:~\d{1,4}~\d{1,3})?)*)$/.exec(part);
    if (!m) return null;
    for (const token of m[4].split('_')) {
      const [a, b, step] = token.split('~').map(Number);
      const last = b === undefined ? a : b;
      if (last >= 1440 || a >= 1440 || (b !== undefined && (step < 1 || b < a || (b - a) / step > 300))) return null;
      for (let min = a; min <= last; min += step || 1) slots.push(`${m[1]}-${m[2]}-${m[3]}T${fromMinutes(min)}`);
    }
  }
  if (!slots.length) return null;
  const judgedIn = offerZone || timeZone;
  const future = slots.filter((s) => isFuture(s, now, judgedIn));
  const expired = future.length === 0 || (expiresAt !== null && expiresAt.getTime() <= now.getTime());
  return { slots: expired ? [] : future, expiresAt, expired, teacher, length, maxPicks, timeZone: offerZone, title, description };
}
