import { supabase } from '../lib/supabase';
import { PremiumOrder } from '../types/database';
import { unwrap } from './helpers';

export const PLANS = {
  monthly: { title: 'Сарын', price: 9900 },
  yearly: { title: 'Жилийн', price: 99000 },
} as const;

export async function listMyOrders(): Promise<PremiumOrder[]> {
  return unwrap(await supabase.from('premium_orders').select('*').order('created_at', { ascending: false }));
}

// Edge Function «Хүлээгдэж буй» захиалга үүсгээд Stripe Checkout холбоос буцаана.
// Үнийг сервер тогтооно. Төлөгдсөнийг stripe-webhook бичнэ.
export async function startCheckout(plan: keyof typeof PLANS): Promise<string> {
  const { data, error } = await supabase.functions.invoke<{ url?: string; error?: string }>('create-checkout', { body: { plan } });
  if (error) {
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(body?.error ?? error.message);
  }
  if (!data?.url) throw new Error(data?.error ?? 'Төлбөрийн холбоос ирсэнгүй');
  return data.url;
}

// Захиалгын төлөв өөрчлөгдөхөд (webhook → paid) шууд мэдэгдэнэ
export function watchMyOrders(userId: string, onChange: () => void) {
  const channel = supabase
    .channel(`orders-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'premium_orders', filter: `user_id=eq.${userId}` }, onChange)
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}
