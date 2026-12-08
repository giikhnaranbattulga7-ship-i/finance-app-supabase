import { router, useFocusEffect, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Chip } from '../../components/Chip';
import { Fab } from '../../components/Fab';
import { Screen } from '../../components/Screen';
import { EmptyView, ErrorView, LoadingView } from '../../components/StateViews';
import { TransactionItem } from '../../components/TransactionItem';
import { monthKey, monthLabel } from '../../lib/format';
import { colors, radius } from '../../lib/theme';
import { parseAmount, validateDate } from '../../lib/validation';
import { listCategories } from '../../services/categories';
import { listTransactions, PAGE_SIZE, TxFilter } from '../../services/transactions';
import { Category, Transaction } from '../../types/database';

const SORTS: { key: NonNullable<TxFilter['sort']>; label: string }[] = [
  { key: 'date_desc', label: 'Шинэ эхэнд' },
  { key: 'date_asc', label: 'Хуучин эхэнд' },
  { key: 'amount_desc', label: 'Их дүн' },
  { key: 'amount_asc', label: 'Бага дүн' },
];

// Гүйлгээний жагсаалт: хайлт, шүүлт, эрэмбэ, infinite scroll, pull-to-refresh
export default function TransactionsScreen() {
  const focused = useIsFocused();
  const [items, setItems] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [type, setType] = useState<TxFilter['type']>('all');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [sort, setSort] = useState<TxFilter['sort']>('date_desc');
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showMore, setShowMore] = useState(false);
  // Дүн ба огнооны хүрээ. Буруу утгыг үл тооно.
  const [minText, setMinText] = useState('');
  const [maxText, setMaxText] = useState('');
  const [fromText, setFromText] = useState('');
  const [toText, setToText] = useState('');
  const requestId = useRef(0); // хуучин хүсэлтийн хариу шинийг дарахаас сэргийлнэ

  // Хайлтыг 400ms debounce хийнэ — үсэг бүрд сервер рүү хүсэлт явуулахгүй
  const [range, setRange] = useState<Pick<TxFilter, 'minAmount' | 'maxAmount' | 'from' | 'to'>>({});
  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(search);
      const next = { minAmount: toAmount(minText), maxAmount: toAmount(maxText), from: validDate(fromText), to: validDate(toText) };
      // Утга өөрчлөгдөөгүй бол дахин ачаалахгүй
      setRange((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    }, 400);
    return () => clearTimeout(t);
  }, [search, minText, maxText, fromText, toText]);

  const filter: TxFilter = { search: debounced, type, categoryId, sort, ...range };

  const load = useCallback(async (nextPage: number, mode: 'initial' | 'more' | 'refresh') => {
    const id = ++requestId.current;
    if (mode === 'initial') setLoading(true);
    if (mode === 'more') setLoadingMore(true);
    if (mode === 'refresh') setRefreshing(true);
    setError(null);
    try {
      const rows = await listTransactions(filter, nextPage);
      if (id !== requestId.current) return;
      setItems((prev) => (nextPage === 0 ? rows : [...prev, ...rows]));
      setPage(nextPage);
      setHasMore(rows.length === PAGE_SIZE);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false); setLoadingMore(false); setRefreshing(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced, type, categoryId, sort, range]);

  // Шүүлт өөрчлөгдөх эсвэл дэлгэц рүү буцаж ирэх бүрд эхний хуудсыг ачаална
  useFocusEffect(useCallback(() => { load(0, 'initial'); }, [load]));

  useEffect(() => {
    listCategories().then(setCategories).catch(() => {});
  }, []);

  const onEndReached = () => {
    if (!hasMore || loadingMore || loading) return;
    load(page + 1, 'more');
  };

  const visibleCats = categories.filter((c) => type === 'all' || c.type === type);
  const activeSort = SORTS.find((s) => s.key === sort)?.label;
  const activeCategory = categories.find((c) => c.id === categoryId)?.name;
  const activeRange = [
    range.minAmount != null || range.maxAmount != null ? `${range.minAmount ?? 0}–${range.maxAmount ?? '∞'} ₮` : null,
    range.from || range.to ? `${range.from ?? '…'} → ${range.to ?? '…'}` : null,
  ];
  const activeExtra = [sort !== 'date_desc' ? activeSort : null, activeCategory, ...activeRange].filter(Boolean).join(' · ');
  const clearRange = () => { setMinText(''); setMaxText(''); setFromText(''); setToText(''); };

  return (
    <Screen title="Гүйлгээ">
      <View style={styles.filters}>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Тэмдэглэлээр хайх..."
          placeholderTextColor={colors.muted}
          style={styles.search}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Chip label="Бүгд" active={type === 'all'} onPress={() => { setType('all'); setCategoryId(null); }} />
          <Chip label="Орлого" active={type === 'income'} onPress={() => { setType('income'); setCategoryId(null); }} />
          <Chip label="Зарлага" active={type === 'expense'} onPress={() => { setType('expense'); setCategoryId(null); }} />
        </ScrollView>
        <Pressable accessibilityRole="button" accessibilityLabel="Шүүлт, эрэмбэ" onPress={() => setShowMore((open) => !open)} style={styles.more}>
          <Text style={styles.moreText}>{showMore ? 'Шүүлтээ хаах' : 'Шүүлт, эрэмбэ'}</Text>
        </Pressable>
        {!showMore && activeExtra ? <Text style={styles.active}>{activeExtra}</Text> : null}
        {showMore ? (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {SORTS.map((s) => <Chip key={s.key} label={s.label} active={sort === s.key} onPress={() => setSort(s.key)} />)}
            </ScrollView>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {visibleCats.map((c) => (
                <Chip key={c.id} label={c.name} active={categoryId === c.id}
                  onPress={() => setCategoryId(categoryId === c.id ? null : c.id)} />
              ))}
            </ScrollView>
            <View style={styles.row}>
              <RangeInput value={minText} onChangeText={setMinText} placeholder="Доод дүн" numeric />
              <RangeInput value={maxText} onChangeText={setMaxText} placeholder="Дээд дүн" numeric />
            </View>
            <View style={styles.row}>
              <RangeInput value={fromText} onChangeText={setFromText} placeholder="Эхлэх YYYY-MM-DD" />
              <RangeInput value={toText} onChangeText={setToText} placeholder="Дуусах YYYY-MM-DD" />
            </View>
            {minText || maxText || fromText || toText ? (
              <Pressable accessibilityRole="button" onPress={clearRange} style={styles.more}>
                <Text style={styles.moreText}>Дүн, огноог цэвэрлэх</Text>
              </Pressable>
            ) : null}
          </>
        ) : null}
      </View>

      {loading ? <LoadingView /> : error && items.length === 0 ? (
        <ErrorView message={error} onRetry={() => load(0, 'initial')} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(t) => t.id}
          renderItem={({ item, index }) => {
            const grouped = sort === 'date_desc' || sort === 'date_asc';
            const previous = items[index - 1];
            const header = grouped && monthKey(item.occurred_at) !== (previous ? monthKey(previous.occurred_at) : '');
            return (
              <View>
                {header ? <Text style={styles.month}>{monthLabel(item.occurred_at)}</Text> : null}
                <TransactionItem tx={item} onPress={() => router.push(`/transaction/${item.id}`)} />
              </View>
            );
          }}
          contentContainerStyle={{ padding: 16, paddingBottom: 100, flexGrow: 1 }}
          onEndReached={onEndReached}
          onEndReachedThreshold={0.4}
          refreshing={refreshing}
          onRefresh={() => load(0, 'refresh')}
          ListEmptyComponent={<EmptyView title="Гүйлгээ олдсонгүй" subtitle="Шүүлтээ өөрчлөх эсвэл шинэ гүйлгээ нэмнэ үү" />}
          ListFooterComponent={loadingMore ? <ActivityIndicator style={{ margin: 16 }} color={colors.primary} /> : undefined}
        />
      )}
      {focused ? <Fab onPress={() => router.push('/transaction/new')} /> : null}
    </Screen>
  );
}

function toAmount(text: string): number | undefined {
  if (!text.trim()) return undefined;
  const n = parseAmount(text);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

function validDate(text: string): string | undefined {
  return text.trim() && !validateDate(text.trim()) ? text.trim() : undefined;
}

function RangeInput({ numeric, ...props }: { value: string; onChangeText: (t: string) => void; placeholder: string; numeric?: boolean }) {
  return (
    <TextInput
      {...props}
      keyboardType={numeric ? 'numeric' : 'numbers-and-punctuation'}
      placeholderTextColor={colors.muted}
      style={[styles.search, styles.half]}
    />
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  half: { flex: 1, fontSize: 14 },
  filters: { paddingHorizontal: 16 },
  search: {
    backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border,
    height: 48, paddingHorizontal: 14, marginBottom: 10, color: colors.text, fontSize: 16,
  },
  month: { color: colors.muted, fontSize: 13, marginBottom: 8, marginTop: 8 },
  more: { minHeight: 48, justifyContent: 'center', marginBottom: 8 },
  moreText: { color: colors.primary, fontSize: 15, fontWeight: '600' },
  active: { color: colors.muted, fontSize: 13, marginBottom: 8 },
});
