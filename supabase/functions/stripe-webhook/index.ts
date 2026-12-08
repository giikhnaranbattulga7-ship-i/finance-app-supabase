// Stripe → webhook → захиалгын төлөв автоматаар «Төлөгдсөн».
// JWT шалгахгүй (Stripe дуудна), харин Stripe-ийн гарын үсгийг заавал шалгана.
// Нууц: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET (private.app_config, эсвэл env).
import { createClient } from 'npm:@supabase/supabase-js@2';
import Stripe from 'npm:stripe@17';

const cryptoProvider = Stripe.createSubtleCryptoProvider();
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

async function getConfig(key: string): Promise<string | null> {
  const fromEnv = Deno.env.get(key);
  if (fromEnv) return fromEnv;
  const { data } = await admin.rpc('get_app_config', { p_key: key });
  return (data as string | null) ?? null;
}

Deno.serve(async (req) => {
  const [secretKey, WEBHOOK_SECRET] = await Promise.all([getConfig('STRIPE_SECRET_KEY'), getConfig('STRIPE_WEBHOOK_SECRET')]);
  if (!secretKey || !WEBHOOK_SECRET) return new Response('Stripe secrets missing', { status: 500 });
  const stripe = new Stripe(secretKey, { httpClient: Stripe.createFetchHttpClient() });
  const signature = req.headers.get('stripe-signature');
  if (!signature) return new Response('Missing signature', { status: 400 });

  let event: Stripe.Event;
  try {
    const body = await req.text(); // гарын үсэг шалгахад түүхий текст хэрэгтэй
    event = await stripe.webhooks.constructEventAsync(
      body, signature, WEBHOOK_SECRET, undefined, cryptoProvider,
    );
  } catch (e) {
    return new Response(`Bad signature: ${(e as Error).message}`, { status: 400 });
  }

  const session = event.data.object as Stripe.Checkout.Session;
  const orderId = session.metadata?.order_id;

  if (orderId && event.type === 'checkout.session.completed' && session.payment_status === 'paid') {
    // pending → paid. Trigger нь is_premium асааж, push илгээнэ.
    const { error } = await admin
      .from('premium_orders')
      .update({ status: 'paid', paid_at: new Date().toISOString(), invoice_id: session.id })
      .eq('id', orderId)
      .eq('status', 'pending');
    if (error) return new Response(error.message, { status: 500 }); // Stripe дахин оролдоно
  }

  if (orderId && event.type === 'checkout.session.expired') {
    await admin.from('premium_orders').update({ status: 'cancelled' }).eq('id', orderId).eq('status', 'pending');
  }

  return new Response(JSON.stringify({ received: true }), { headers: { 'Content-Type': 'application/json' } });
});
