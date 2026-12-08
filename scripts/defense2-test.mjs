// Хамгаалалт-2 шалгалт: push токен RLS, төсвийн анхааруулга, баримтын Storage RLS,
// дүнгийн шүүлт, админ статистик, create-checkout. Бодит Supabase дээр ажиллана.
// Ажиллуулах: EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY,
//   TEST_USER_EMAIL, TEST_USER_PASSWORD, TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD
import { createClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const client = () => createClient(url, key, { auth: { persistSession: false } });
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`); };

const user = client();
const admin = client();
const { data: u } = await user.auth.signInWithPassword({ email: process.env.TEST_USER_EMAIL, password: process.env.TEST_USER_PASSWORD });
const { data: a } = await admin.auth.signInWithPassword({ email: process.env.TEST_ADMIN_EMAIL, password: process.env.TEST_ADMIN_PASSWORD });
ok('user нэвтэрлээ', !!u?.user);
ok('admin нэвтэрлээ', !!a?.user);
const uid = u.user.id;

// --- Төсөв хэтрэх → alerted_at
const { data: cat } = await user.from('categories').select('id').is('user_id', null).eq('type', 'expense').limit(1).single();
const { data: acc } = await user.from('accounts').insert({ user_id: uid, name: 'TEST шалгалт', type: 'cash', initial_balance: 0 }).select().single();
const month = new Date().toISOString().slice(0, 8) + '01';
const today = new Date().toISOString().slice(0, 10);
const { data: bud } = await user.from('budgets').insert({ user_id: uid, category_id: cat.id, month, limit_amount: 1000 }).select().single();
const { data: tx } = await user.from('transactions').insert({ user_id: uid, account_id: acc.id, category_id: cat.id, type: 'expense', amount: 1500, occurred_at: today, note: 'TEST' }).select().single();
const { data: bud2 } = await user.from('budgets').select('alerted_at').eq('id', bud.id).single();
ok('төсөв хэтрэхэд alerted_at бичигдэв', !!bud2?.alerted_at);

// --- Дүнгийн шүүлт
const { data: f1 } = await user.from('transactions').select('id').gte('amount', 1400).lte('amount', 1600);
const { data: f2 } = await user.from('transactions').select('id').gte('amount', 2000);
ok('дүнгийн шүүлт', f1.some((r) => r.id === tx.id) && !f2.some((r) => r.id === tx.id));

// --- Push токен
const bad = await user.rpc('register_push_token', { p_token: 'not-a-token', p_platform: 'ios' });
ok('буруу токен татгалзав', !!bad.error);
const tok = `ExponentPushToken[defense2-test-${Date.now()}]`;
const good = await user.rpc('register_push_token', { p_token: tok, p_platform: 'ios' });
ok('токен бүртгэгдэв', !good.error, good.error?.message);
const { data: mine } = await user.from('push_tokens').select('token').eq('token', tok);
const { data: theirs } = await admin.from('push_tokens').select('token').eq('token', tok);
ok('токен зөвхөн эзэндээ харагдана', mine.length === 1 && theirs.length === 0);
const direct = await user.from('push_tokens').insert({ token: 'ExponentPushToken[x]', user_id: uid, platform: 'ios' });
ok('шууд insert хориотой (зөвхөн RPC)', !!direct.error);
const sendPush = await user.rpc('send_push', { p_user: uid, p_title: 'x', p_body: 'x' });
ok('апп send_push дуудаж чадахгүй', !!sendPush.error);
await user.from('push_tokens').delete().eq('token', tok);

// --- Баримтын зураг (Storage RLS)
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
const own = await user.storage.from('receipts').upload(`${uid}/${tx.id}.jpg`, jpeg, { contentType: 'image/jpeg', upsert: true });
ok('өөрийн хавтсанд upload', !own.error, own.error?.message);
const other = await user.storage.from('receipts').upload(`${a.user.id}/hack.jpg`, jpeg, { contentType: 'image/jpeg' });
ok('бусдын хавтсанд upload хориотой', !!other.error);
const signed = await user.storage.from('receipts').createSignedUrl(`${uid}/${tx.id}.jpg`, 60);
ok('signed URL', !!signed.data?.signedUrl);
const peek = await admin.storage.from('receipts').createSignedUrl(`${uid}/${tx.id}.jpg`, 60);
ok('бусад хэрэглэгч баримт харахгүй', !peek.data?.signedUrl);
const upd = await user.from('transactions').update({ receipt_path: `${uid}/${tx.id}.jpg` }).eq('id', tx.id).select('receipt_path').single();
ok('receipt_path хадгалагдав', upd.data?.receipt_path === `${uid}/${tx.id}.jpg`);
await user.storage.from('receipts').remove([`${uid}/${tx.id}.jpg`]);

// --- Админ статистик
const ap = await admin.from('profiles').select('id');
const up = await user.from('profiles').select('id');
ok('админ бүх профайл харна', ap.data.length > 1 && up.data.length === 1);

// --- create-checkout
const { data: co, error: coErr } = await user.functions.invoke('create-checkout', { body: { plan: 'monthly' } });
let coBody = co;
if (coErr) coBody = await coErr.context?.json?.().catch(() => null);
console.log('INFO  create-checkout:', co?.url ? 'Stripe URL ирлээ' : JSON.stringify(coBody));
if (co?.orderId) {
  const { data: ord } = await user.from('premium_orders').select('status, invoice_id').eq('id', co.orderId).single();
  ok('захиалга pending, Stripe session холбогдсон', ord.status === 'pending' && ord.invoice_id?.startsWith('cs_test_'));
}

// --- Цэвэрлэгээ
await user.from('transactions').delete().eq('id', tx.id);
await user.from('budgets').delete().eq('id', bud.id);
await user.from('accounts').delete().eq('id', acc.id);

console.log(`\nНийт: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
