# Z Money

Хувийн орлого, зарлагаа бүртгэж, сарын төсвөө хянадаг мобайл апп. SWM231 Мобайл програмчлал, улирлын бие даалт (Хамгаалалт-2).

**Асуудал.** Банкны апп зөвхөн тухайн банкныхаа гүйлгээг харуулдаг. Бэлэн мөнгө, өөр банкны данс, ангиллын төсөв нэг дор нэгддэггүй.
**Шийдэл.** Z Money бүх дансны үлдэгдлийг MNT-ээр нэгтгэж, гүйлгээг ангилал, шошгоор бүртгэнэ. Ангилал бүрт сарын төсөв тавьж, хэтэрвэл push мэдэгдэл илгээнэ.

Дизайн: хар `#000000`, карт `#121212`, цагаан үсэг, ногоон `#00BA7C`. Жишээ, хуурамч өгөгдөл байхгүй.

## Боломжууд

| Шаардлага | Хэрэгжүүлэлт |
|---|---|
| Бүртгэл ба эрх | Бүртгүүлэх, нэвтрэх, гарах, нууц үг сэргээх. Session `expo-secure-store`-д. `Stack.Protected`-оор зочин / хэрэглэгч / админ дэлгэц хамгаална. |
| Өгөгдлийн сан | 9 хүснэгт (PK/FK, 1:N, N:M `transaction_tags`). ERD: `docs/erd.png`. |
| CRUD | Данс, гүйлгээ, төсөв, ангилал, шошго. Форм шалгалттай, устгахаас өмнө баталгаажуулна. |
| Камер ба зураг | Гүйлгээнд баримтын зураг: камер эсвэл цомгоос, 1280px болгож JPEG 60% шахна, урьдчилан харуулна, Storage `receipts`-д хадгална. |
| Төлбөр | Stripe Checkout (test mode). Edge Function захиалга үүсгэнэ → Stripe → webhook → «Хүлээгдэж буй» нь «Төлөгдсөн» болно (realtime). |
| Push мэдэгдэл | `expo-notifications`. Төсөв хэтрэх, төлбөр төлөгдөх үед Expo Push API-гаар (pg_net trigger). |
| Хайлт ба шүүлт | Тэмдэглэлээр хайх, төрөл, ангилал, дүнгийн хүрээ, огнооны хүрээ, эрэмбэ. Infinite scroll, pull-to-refresh. |
| Админ | Хэрэглэгч, гүйлгээ, захиалгын тоо, төлөгдсөн орлого, сарын бүртгэлийн график, төлбөрийн жагсаалт. |
| UI/UX | Ачаалж буй, хоосон, алдааны төлөв, интернэт тасарсан мэдэгдэл (NetInfo). |
| Аюулгүй байдал | Бүх хүснэгтэд RLS. Апп-д зөвхөн anon түлхүүр. Stripe түлхүүр зөвхөн Supabase function secrets-д. |

## Технологи

| Хэсэг | Юу |
|---|---|
| Апп | React Native 0.88, Expo SDK 58, TypeScript, Expo Router (Stack + 3 таб) |
| Backend | Supabase Auth, PostgreSQL, RLS, Storage, Realtime, Edge Functions (Deno), pg_net |
| Төлбөр | Stripe Checkout test mode + webhook |
| Build | EAS Build: Android APK (`preview`), iOS (`production`) |

## Хүснэгтүүд

| Хүснэгт | Холбоо |
|---|---|
| `profiles` | `auth.users`-тай 1:1. `role`: user, admin. `is_premium`. |
| `accounts` | Хэрэглэгч 1:N данс |
| `categories` | `user_id` хоосон бол үндсэн ангилал. Өөрийн ангилал 1:N |
| `transactions` | Данс 1:N, ангилал 1:N. `receipt_path` нь Storage дахь зураг |
| `budgets` | Ангилал 1:N сарын төсөв. `alerted_at` нь push нэг л удаа явуулна |
| `tags` | Хэрэглэгч 1:N шошго |
| `transaction_tags` | Гүйлгээ ба шошго N:M |
| `premium_orders` | Хэрэглэгч 1:N захиалга. `pending` → `paid` / `cancelled`. `invoice_id` = Stripe session |
| `push_tokens` | Хэрэглэгч 1:N төхөөрөмж |

`account_balances` нь view (RLS-ийг хүндэтгэнэ).

## Төлбөрийн урсгал

1. Апп → `create-checkout` Edge Function (хэрэглэгчийн JWT-тэй).
2. Функц `premium_orders`-д «Хүлээгдэж буй» мөр үүсгэж, Stripe Checkout Session нээнэ. Үнийг сервер тогтооно.
3. Апп Stripe-ийн төлбөрийн хуудсыг нээнэ (`expo-web-browser`).
4. Stripe → `stripe-webhook` функц. Гарын үсгийг `STRIPE_WEBHOOK_SECRET`-ээр шалгаад захиалгыг «Төлөгдсөн» болгоно.
5. Trigger `on_order_paid` хэрэглэгчийг Premium болгож, push илгээнэ. Апп realtime-аар төлөвийг шууд харуулна.

### Төлбөр туршиж үзэх

1. Туршилтын хэрэглэгчээр нэвтэрнэ → Профайл → **Premium болох** → **Төлөх**.
2. Stripe хуудсанд карт: `4242 4242 4242 4242`, хугацаа дурын ирээдүйн огноо (ж: `12/34`), CVC `123`, ZIP `12345`.
3. Төлсний дараа апп руу буцахад захиалга «Төлөгдсөн», профайл дээр Premium гарна. Админ самбарт төлбөр харагдана.

Бодит мөнгө хасагдахгүй (Stripe test mode).

## Туршилтын эрх

Админ болон энгийн хэрэглэгчийн туршилтын эрхийг багшид тусад нь өгнө. Repo-д нууц үг байхгүй.

## Ажиллуулах

```bash
npm install
cp .env.example .env   # Supabase URL ба anon түлхүүрээ бичнэ
npx expo start
```

`.env` (зөвхөн нийтийн утга):

```bash
EXPO_PUBLIC_SUPABASE_URL=https://YOUR-REF.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
```

`service_role`, Stripe түлхүүрийг `.env` болон апп-ын кодонд хэзээ ч бүү хий. `.env` commit хийгдэхгүй.

Push, камер, төлбөрийн буцах урсгалыг бодит утсан дээр (APK / TestFlight) шалгана. Expo Go-д push ажиллахгүй.

## Өгөгдлийн сан ба функц

1. Supabase SQL Editor дээр `supabase/schema.sql`, `supabase/seed.sql` (үндсэн ангилал).
2. `supabase/migrations/` доторх файлуудыг нэрийн дарааллаар.
3. Edge Functions:

```bash
npx supabase functions deploy create-checkout --project-ref YOUR-REF
npx supabase functions deploy stripe-webhook --no-verify-jwt --project-ref YOUR-REF
npx supabase secrets set STRIPE_SECRET_KEY=sk_test_... STRIPE_WEBHOOK_SECRET=whsec_... --project-ref YOUR-REF
```

4. Stripe Dashboard (test mode) → Webhooks → `https://YOUR-REF.supabase.co/functions/v1/stripe-webhook`, үйл явдал: `checkout.session.completed`, `checkout.session.expired`.

## EAS Build

Expo төсөл: `@giikhnaran/z-money`. `EXPO_PUBLIC_*` утгууд EAS Environment variables-д (development, preview, production).

```bash
npm install -g eas-cli
eas login
eas build -p android --profile preview      # APK, утсанд шууд суулгана
eas build -p ios --profile production       # TestFlight (Apple Developer эрх шаардлагатай)
eas submit -p ios --profile production
```

Android push-д Firebase (FCM) тохиргоо хэрэгтэй: `eas credentials` → Android → Google Service Account Key (FCM V1).

## Шалгалт

```bash
npm run typecheck
npm run lint
npm run test:rls        # Auth + CRUD + RLS
npm run test:defense2   # push токен, төсвийн анхааруулга, Storage RLS, checkout
```

Тестийн эрхийг орчны хувьсагчаар өгнө (скриптийн эхэнд бичсэн).

## Холбоос

- Web: https://z-money-giikhnaran.vercel.app
- Figma: https://www.figma.com/design/BNT3uFJnOSpv7TdKDsNn6E
- ERD: https://www.figma.com/board/qMLQgmvIpDX0IEIOGsaYRB
