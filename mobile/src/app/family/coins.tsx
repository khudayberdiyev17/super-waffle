import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { CoinRow, CoinValue, GiftImage, num, Segments } from "../../components/coin";
import { FamilyScreen } from "../../components/familyKit";
import { Sheet } from "../../components/shell";
import { Button, Card, Empty, ErrorView, Loading, useToast } from "../../components/ui";
import { api, type CabinetChild, type CoinShop, type CoinWallet, type Reward } from "../../lib/api";
import { useFamily } from "../../lib/family";
import { isoDate, longDate } from "../../lib/format";
import { c } from "../../lib/theme";
import { useLoad } from "../../lib/useLoad";

const ORDER: Record<string, { label: string; fg: string; bg: string }> = {
  PENDING: { label: "Kutilmoqda", fg: c.warning, bg: c.warningSoft },
  GIVEN: { label: "Berildi", fg: c.success, bg: c.successSoft },
  CANCELLED: { label: "Bekor qilindi", fg: c.muted, bg: c.surface },
};

export default function CoinsScreen() {
  const toast = useToast();
  const [stamp, setStamp] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  return (
    <View style={{ flex: 1 }}>
      <FamilyScreen
        title="Coinlar"
        refreshing={refreshing}
        onRefresh={() => {
          setRefreshing(true);
          setStamp((n) => n + 1);
          setTimeout(() => setRefreshing(false), 600);
        }}
      >
        {(child) => <Body key={child.id} child={child} stamp={stamp} toast={toast.show} />}
      </FamilyScreen>
      {toast.node}
    </View>
  );
}

/** Coins of one pupil: balance, streak, why each coin came, and the gift shop. */
function Body({ child, stamp, toast }: { child: CabinetChild; stamp: number; toast: (t: string, k?: "ok" | "error") => void }) {
  const fam = useFamily();
  const [tab, setTab] = useState<"history" | "shop" | "orders">("history");
  const [page, setPage] = useState(1);
  const [buying, setBuying] = useState<Reward | null>(null);
  const [busy, setBusy] = useState(false);
  const wallet = useLoad<CoinWallet>(`coins/wallet/${child.id}?page=${page}&v=${stamp}`);
  const shop = useLoad<CoinShop>(`coins/shop/${child.id}?v=${stamp}`);
  // Keep the header on screen while another page of history loads.
  const [last, setLast] = useState<CoinWallet | null>(null);
  if (wallet.data && wallet.data !== last) setLast(wallet.data);
  const w = wallet.data ?? last;
  if (!w) return wallet.error ? <ErrorView message={wallet.error} onRetry={() => void wallet.reload()} /> : <Loading />;
  const s = shop.data;
  const pages = Math.ceil(w.total / w.pageSize);
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast(ok);
      return true;
    } catch (e) {
      toast((e as Error).message, "error");
      return false;
    } finally {
      setBusy(false);
      void wallet.reload();
      void shop.reload();
      fam.reloadCoins();
    }
  };
  const ways = [
    w.rules.mark ? `${w.rules.topMark}${w.rules.topMark === 5 ? "" : "+"} baho: ${w.rules.mark}` : "",
    w.rules.conduct ? `a'lo xulq: ${w.rules.conduct}` : "",
    w.rules.streak ? `${w.rules.streakDays} kun davomat: ${w.rules.streak}` : "",
    w.rules.payment ? `o'z vaqtida to'lov: ${w.rules.payment}` : "",
  ].filter(Boolean);
  return (
    <>
      <View style={st.hero}>
        <Text style={st.heroLabel}>Akademik coin</Text>
        <CoinValue value={w.academic} size={34} color="#78350F" />
        <Text style={st.heroLabel}>Sovg'a va auksion uchun</Text>
      </View>
      <View style={[st.hero, { backgroundColor: "#F0FDFA", borderColor: "#5EEAD4" }]}>
        <Text style={[st.heroLabel, { color: "#115E59" }]}>Tizim coin</Text>
        <CoinValue kind="SYSTEM" value={w.system} size={34} color="#134E4A" />
        <Text style={[st.heroLabel, { color: "#115E59" }]}>NIS GAME uchun</Text>
      </View>
      {w.visits.coins || w.visits.daily ? (
        <Card style={{ gap: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Ionicons name="calendar" size={22} color="#0F766E" />
            <Text style={st.strong}>Kirish seriyasi: {w.visits.days} kun</Text>
          </View>
          <View style={st.track}>
            <View style={[st.fill, { backgroundColor: "#0F766E", width: `${((w.visits.days % w.visits.goal || (w.visits.days ? w.visits.goal : 0)) / w.visits.goal) * 100}%` }]} />
          </View>
          <Text style={st.muted}>{[w.visits.daily ? `Har kuni ${w.visits.daily} coin` : "", w.visits.coins ? `har ${w.visits.goal} kunda yana ${w.visits.coins} coin` : ""].filter(Boolean).join(", ")}. Bir kun qoldirsang, noldan boshlanadi.</Text>
        </Card>
      ) : null}
      {w.streak.coins ? (
        <Card style={{ gap: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Ionicons name="flame" size={22} color="#EA580C" />
            <Text style={st.strong}>
              Davomat seriyasi: {w.streak.days} / {w.streak.goal} kun
            </Text>
          </View>
          <View style={st.track}>
            <View style={[st.fill, { width: `${Math.min(100, (w.streak.days / w.streak.goal) * 100)}%` }]} />
          </View>
          <Text style={st.muted}>
            Yana {Math.max(0, w.streak.goal - w.streak.days)} o'quv kuni dars qoldirmasa, {w.streak.coins} coin. Bugungi kun ertaga qo'shiladi.
          </Text>
        </Card>
      ) : null}
      <Segments
        value={tab}
        onChange={setTab}
        options={[
          { value: "history", label: "Tarix" },
          { value: "shop", label: "Sovg'alar" },
          { value: "orders", label: "Buyurtmalar" },
        ]}
      />

      {tab === "history" ? (
        <>
          {ways.length ? <Text style={st.muted}>Coin beriladi: {ways.join(" · ")}</Text> : null}
          {w.items.length ? w.items.map((e) => <CoinRow key={e.id} e={e} />) : <Empty icon="star-outline" title="Hali coin yo'q" text="A'lo baho ol, dars qoldirma: birinchi coinlaring shu yerda chiqadi." />}
          {pages > 1 ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Button title="Oldingi" variant="outline" disabled={page <= 1} onPress={() => setPage(page - 1)} style={{ flex: 1 }} />
              <Text style={st.muted}>
                {page} / {pages}
              </Text>
              <Button title="Keyingi" variant="outline" disabled={page >= pages} onPress={() => setPage(page + 1)} style={{ flex: 1 }} />
            </View>
          ) : null}
        </>
      ) : !s ? (
        shop.error ? (
          <ErrorView message={shop.error} onRetry={() => void shop.reload()} />
        ) : (
          <Loading />
        )
      ) : tab === "shop" ? (
        s.rewards.length ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
            {s.rewards.map((r) => {
              const lack = r.price - s.balance;
              return (
                <View key={r.id} style={st.gift}>
                  <GiftImage id={r.imageId} height={120} />
                  <View style={{ padding: 12, gap: 8, flex: 1 }}>
                    <Text style={st.strong}>{r.name}</Text>
                    {r.description ? <Text style={st.muted}>{r.description}</Text> : null}
                    <View style={{ flex: 1 }} />
                    <CoinValue value={r.price} size={17} />
                    {r.stock === 0 ? (
                      <Text style={st.lack}>Tugagan</Text>
                    ) : lack > 0 ? (
                      <Text style={st.lack}>Yana {num(lack)} akademik coin</Text>
                    ) : s.canBuy ? (
                      <Button title="Olish" onPress={() => setBuying(r)} />
                    ) : (
                      <Text style={[st.lack, { color: c.success }]}>Coin yetadi</Text>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        ) : (
          <Empty icon="gift-outline" title="Do'kon hali bo'sh" text="Maktab sovg'alarni qo'shgach shu yerda ko'rinadi." />
        )
      ) : s.orders.length ? (
        s.orders.map((o) => (
          <Card key={o.id} style={{ gap: 10 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={st.strong}>{o.name}</Text>
                <Text style={st.muted}>
                  {longDate(isoDate(new Date(o.createdAt)))}
                  {o.note ? ` · ${o.note}` : ""}
                </Text>
              </View>
              <CoinValue value={o.price} />
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 32 }}>
              <View style={[st.pill, { backgroundColor: ORDER[o.status].bg }]}>
                <Text style={{ color: ORDER[o.status].fg, fontWeight: "700", fontSize: 13 }}>{ORDER[o.status].label}</Text>
              </View>
              {o.status === "PENDING" && s.canBuy ? <Button title="Bekor qilish" variant="ghost" disabled={busy} onPress={() => void act(() => api(`coins/orders/${o.id}/cancel`, { studentId: child.id }), "Bekor qilindi, coin qaytdi")} /> : null}
            </View>
          </Card>
        ))
      ) : (
        <Empty icon="bag-outline" title="Hali sovg'a olmagansiz" />
      )}

      <Sheet visible={!!buying} title="Sovg'ani olasizmi?" onClose={() => setBuying(null)}>
        {buying ? (
          <>
            <Text style={[st.strong, { textAlign: "center" }]}>{buying.name}</Text>
            <View style={st.line}>
              <Text style={st.muted}>Narxi</Text>
              <CoinValue value={buying.price} />
            </View>
            <View style={st.line}>
              <Text style={st.muted}>Keyin qoladi</Text>
              <CoinValue value={(s?.balance ?? 0) - buying.price} />
            </View>
            <Button
              title="Ha, olaman"
              busy={busy}
              onPress={() =>
                void act(() => api("coins/buy", { studentId: child.id, rewardId: buying.id, price: buying.price }), "Buyurtma berildi. Sovg'ani maktabdan oling.").then((ok) => {
                  setBuying(null);
                  if (ok) setTab("orders");
                })
              }
            />
          </>
        ) : null}
      </Sheet>
    </>
  );
}

const st = StyleSheet.create({
  hero: { backgroundColor: "#FFFBEB", borderWidth: 1, borderColor: "#FCD34D", borderRadius: 18, padding: 18, gap: 6, alignItems: "center" },
  heroLabel: { color: "#92400E", fontSize: 14, fontWeight: "600" },
  strong: { fontSize: 16, fontWeight: "700", color: c.fg },
  muted: { fontSize: 14, color: c.muted, lineHeight: 20 },
  track: { height: 10, borderRadius: 5, backgroundColor: c.surface, overflow: "hidden" },
  fill: { height: 10, borderRadius: 5, backgroundColor: "#EA580C" },
  gift: { flexGrow: 1, flexBasis: "45%", maxWidth: 260, backgroundColor: c.card, borderRadius: 16, borderWidth: 1, borderColor: c.border, overflow: "hidden" },
  lack: { fontSize: 14, fontWeight: "700", color: c.muted, minHeight: 24 },
  pill: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  line: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
});
