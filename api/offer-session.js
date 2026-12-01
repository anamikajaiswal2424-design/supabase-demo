import { supabaseDb } from '../lib/supabase.js';
import { getOrCreateOfferSession, offerSessionActive } from '../lib/offerSession.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Cookie');
  if (req.method !== 'GET') return res.status(405).json({ success: false, error: 'Method not allowed' });
  try {
    const session = await getOrCreateOfferSession(await supabaseDb(), req, res);
    return res.status(200).json({
      success: true,
      offerEndsAt: new Date(session.offerEndsAt).toISOString(),
      offerActive: offerSessionActive(session),
      durationSeconds: 60 * 60,
    });
  } catch (error) {
    console.error('offer-session', error?.name || 'Error', error?.code || '');
    return res.status(503).json({ success: false, error: 'Offer timer is temporarily unavailable' });
  }
}
