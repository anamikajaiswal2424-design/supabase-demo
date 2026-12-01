import { eq } from './supabase.js';
import { createHash, randomBytes } from 'node:crypto';

export const OFFER_DURATION_MS = 60 * 60 * 1000;
const OFFER_COOKIE = 'winteraura_offer';
const COOKIE_MAX_AGE_SECONDS = 400 * 24 * 60 * 60;
const SESSION_RETENTION_MS = COOKIE_MAX_AGE_SECONDS * 1000;
const TOKEN_PATTERN = /^[0-9a-f]{64}$/;

export function offerTokenFromCookie(header = '') {
  for (const part of String(header).split(';')) {
    const [name, ...valueParts] = part.trim().split('=');
    if (name !== OFFER_COOKIE) continue;
    const value = valueParts.join('=');
    return TOKEN_PATTERN.test(value) ? value : '';
  }
  return '';
}

const tokenHash = token => createHash('sha256').update(token).digest('hex');

export function createOfferSessionRecord(token, now = new Date()) {
  const startedAt = new Date(now);
  return {
    _id: tokenHash(token),
    startedAt,
    offerEndsAt: new Date(startedAt.getTime() + OFFER_DURATION_MS),
    deleteAfter: new Date(startedAt.getTime() + SESSION_RETENTION_MS),
  };
}

export function offerSessionActive(session, now = Date.now()) {
  const end = new Date(session?.offerEndsAt).getTime();
  return Number.isFinite(end) && Number(now) < end;
}

function cookieValue(token) {
  const secure = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  return `${OFFER_COOKIE}=${token}; Path=/; Max-Age=${COOKIE_MAX_AGE_SECONDS}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}

function hydrate(session){return session?{...session,startedAt:new Date(session.startedAt),offerEndsAt:new Date(session.offerEndsAt),deleteAfter:new Date(session.deleteAfter)}:null;}
export async function findOfferSession(db,req){
  const token=offerTokenFromCookie(req?.headers?.cookie);
  return token?hydrate(await db.one('winteraura_offer_sessions',{_id:eq(tokenHash(token))})):null;
}
export async function getOrCreateOfferSession(db,req,res,now=new Date()){
  let session=await findOfferSession(db,req);
  if(!session||!offerSessionActive(session,now.getTime())){
    const token=randomBytes(32).toString('hex');
    session=createOfferSessionRecord(token,now);
    await db.insert('winteraura_offer_sessions',session);
    res.setHeader('Set-Cookie',cookieValue(token));
  }
  return session;
}
