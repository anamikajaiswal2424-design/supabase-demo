import { createHash } from 'node:crypto';
import { supabaseDb,eq } from '../lib/supabase.js';
import { fetchCatalog } from '../lib/catalog.js';

const FIVE_MINUTES = 5 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const validHandle = x => typeof x === 'string' && /^[a-z0-9][a-z0-9_-]{0,139}$/i.test(x);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const handle = req.body?.handle;
  const sessionId = req.body?.sessionId;
  if (!validHandle(handle) || typeof sessionId !== 'string' || !/^[0-9a-f-]{36}$/i.test(sessionId)) {
    return res.status(400).json({ error: 'Invalid product or session' });
  }
  try {
    const catalog = await fetchCatalog();
    if (!catalog.some(p => p.handle === handle)) return res.status(404).json({ error: 'Product not found' });
    const db=await supabaseDb();
    const now=new Date();
    const id=createHash('sha256').update(handle+':'+sessionId).digest('hex');
    await db.upsert('winteraura_product_view_sessions',{_id:id,handle,lastSeen:now.toISOString(),expiresAt:new Date(now.getTime()+FIVE_MINUTES).toISOString()},'_id');
    const [activeSessions,recentPurchase]=await Promise.all([
      db.count('winteraura_product_view_sessions',{handle:eq(handle),lastSeen:'gte.'+new Date(now.getTime()-FIVE_MINUTES).toISOString()}),
      db.one('winteraura_store_orders',{select:'paidAt',status:'eq.paid',lines:'cs.'+JSON.stringify([{handle}]),paidAt:'gte.'+new Date(now.getTime()-DAY).toISOString(),order:'paidAt.desc'})
    ]);
    return res.status(200).json({
      activeSessions,
      windowMinutes: 5,
      recentPurchaseAt: recentPurchase?.paidAt || null
    });
  } catch (error) {
    console.error('product-activity', error?.name || 'Error', error?.code || '');
    return res.status(503).json({
      error: 'Live activity unavailable'
    });
  }
}
