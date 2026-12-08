import * as WebBrowser from 'expo-web-browser';
import { useEffect, useRef, useState } from 'react';
import { Platform, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ErrorView, LoadingView } from '../components/StateViews';
import { useAuth } from '../context/AuthContext';
import { useFocusData } from '../hooks/useAsync';
import { formatDate, formatMoney } from '../lib/format';
import { ORDER_STATUS } from '../lib/labels';
import { showMessage } from '../lib/confirm';
import { colors } from '../lib/theme';
import { listMyOrders, PLANS, startCheckout, watchMyOrders } from '../services/premium';

type Plan = keyof typeof PLANS;

// Premium: Stripe Checkout (test mode) → webhook → «Хүлээгдэж буй» нь «Төлөгдсөн» болно
export default function PremiumScreen() {
  const { session, profile, refreshProfile } = useAuth();
  const userId = session?.user.id;
  const { data, loading, error, refreshing, refresh, reload } = useFocusData(listMyOrders);
  const [busy, setBusy] = useState<Plan | null>(null);

  // Webhook төлөвийг өөрчлөхөд жагсаалт ба premium тэмдэг шууд шинэчлэгдэнэ
  const onChange = useRef(() => {});
  useEffect(() => { onChange.current = () => { reload(); refreshProfile(); }; });
  useEffect(() => {
    if (!userId) return;
    return watchMyOrders(userId, () => onChange.current());
  }, [userId]);

  const pay = async (plan: Plan) => {
    setBusy(plan);
    try {
      const url = await startCheckout(plan);
      if (Platform.OS === 'web') {
        window.location.assign(url);
        return;
      }
      await WebBrowser.openBrowserAsync(url); // хаагдахад энд буцаж ирнэ
      reload();
      refreshProfile();
    } catch (e) {
      showMessage('Төлбөр эхэлсэнгүй', (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (loading && !data) return <LoadingView />;
  if (error && !data) return <ErrorView message={error} onRetry={() => reload()} />;

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}
    >
      {profile?.is_premium ? (
        <Card style={{ backgroundColor: colors.primary }}>
          <Text style={styles.heroTitle}>Premium идэвхтэй</Text>
          <Text style={styles.heroText}>Төлбөр баталгаажсан.</Text>
        </Card>
      ) : null}

      {(Object.keys(PLANS) as Plan[]).map((p) => (
        <Card key={p}>
          <Text style={styles.plan}>{PLANS[p].title} багц</Text>
          <Text style={styles.price}>{formatMoney(PLANS[p].price)}</Text>
          <Button title="Төлөх" onPress={() => pay(p)} loading={busy === p} disabled={busy !== null} />
        </Card>
      ))}
      <Text style={styles.note}>Stripe-ийн туршилтын орчин. Бодит мөнгө хасагдахгүй.</Text>

      <Text style={styles.h}>Миний захиалгууд</Text>
      {data?.length === 0 ? <Text style={styles.note}>Захиалга алга</Text> : null}
      {data?.map((o) => (
        <View key={o.id} style={styles.row}>
          <Text style={styles.rowText}>{PLANS[o.plan].title} · {formatDate(o.created_at)}</Text>
          <Text style={{ color: o.status === 'paid' ? colors.primary : colors.muted, fontWeight: '600' }}>{ORDER_STATUS[o.status]}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, width: '100%', maxWidth: 640, alignSelf: 'center' },
  heroTitle: { color: colors.onAccent, fontSize: 24, fontWeight: '800', marginBottom: 6 },
  heroText: { color: colors.onAccent, lineHeight: 22 },
  plan: { fontSize: 16, fontWeight: '600', color: colors.text },
  price: { fontSize: 26, fontWeight: '800', color: colors.primary, marginVertical: 8 },
  note: { color: colors.muted, marginBottom: 8 },
  h: { fontSize: 16, fontWeight: '700', marginVertical: 10, color: colors.text },
  row: { flexDirection: 'row', backgroundColor: colors.card, padding: 14, borderRadius: 12, marginBottom: 8 },
  rowText: { flex: 1, color: colors.text },
});
