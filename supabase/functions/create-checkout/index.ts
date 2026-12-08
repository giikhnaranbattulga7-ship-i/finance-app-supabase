// Нэвтэрсэн хэрэглэгчид Premium захиалга үүсгээд Stripe Checkout (test mode) холбоос буцаана.
// Нууц түлхүүр: private.app_config (get_app_config RPC, зөвхөн service_role), эсвэл env STRIPE_SECRET_KEY.
import { createClient } from 'npm:@supabase/supabase-js@2';
import Stripe from 'npm:stripe@17';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

const serviceClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

// Нууц утгыг env-ээс, байхгүй бол private.app_config-оос уншина
async function getConfig(key: string): Promise<string | null> {
  const fromEnv = Deno.env.get(key);
  if (fromEnv) return fromEnv;
  const { data } = await serviceClient.rpc('get_app_config', { p_key: key });
  return (data as string | null) ?? null;
}

let stripe: Stripe | null = null;
async function getStripe(): Promise<Stripe | null> {
  if (stripe) return stripe;
  const key = await getConfig('STRIPE_SECRET_KEY');
  if (!key) return null;
  stripe = new Stripe(key, { httpClient: Stripe.createFetchHttpClient() });
  return stripe;
}

// Үнийг сервер дээр тогтооно. Апп-аас ирсэн дүнд итгэхгүй.
const PLANS = {
  monthly: { name: 'Z Money Premium · Сарын', amount: 9900 },
  yearly: { name: 'Z Money Premium · Жилийн', amount: 99000 },
} as const;
type Plan = keyof typeof PLANS;

const APP_URL = Deno.env.get('APP_URL') ?? 'https://z-money-giikhnaran.vercel.app';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const stripeClient = await getStripe();
  if (!stripeClient) return json({ error: 'Төлбөрийн тохиргоо дутуу (STRIPE_SECRET_KEY)' }, 500);

  // Хэрэглэгчийн JWT-ээр client үүсгэнэ → RLS хэрэглэгчийн эрхээр ажиллана
  const authHeader = req.headers.get('Authorization') ?? '';
  const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: 'Нэвтрээгүй байна' }, 401);

  const { plan } = (await req.json().catch(() => ({}))) as { plan?: Plan };
  if (!plan || !(plan in PLANS)) return json({ error: 'Буруу багц' }, 400);
  const { name, amount } = PLANS[plan];

  // 1) «Хүлээгдэж буй» захиалга (RLS: зөвхөн өөрийн, зөвхөн pending)
  const { data: order, error } = await userClient
    .from('premium_orders')
    .insert({ user_id: user.id, plan, amount })
    .select()
    .single();
  if (error || !order) return json({ error: error?.message ?? 'Захиалга үүссэнгүй' }, 400);

  try {
    // 2) Stripe Checkout Session. MNT нь 2 оронтой валют тул ×100.
    const session = await stripeClient.checkout.sessions.create({
      mode: 'payment',
      line_items: [{ quantity: 1, price_data: { currency: 'mnt', unit_amount: amount * 100, product_data: { name } } }],
      client_reference_id: order.id,
      metadata: { order_id: order.id, user_id: user.id },
      customer_email: user.email,
      success_url: `${APP_URL}/premium?paid=1`,
      cancel_url: `${APP_URL}/premium`,
      expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
    });

    // 3) Session id-г хадгална (хэрэглэгч order-оо засах эрхгүй тул service role)
    await serviceClient.from('premium_orders').update({ invoice_id: session.id }).eq('id', order.id);

    return json({ url: session.url, orderId: order.id });
  } catch (e) {
    return json({ error: (e as Error).message }, 502);
  }
});
