import { useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, Switch, Text, View } from "react-native";
import { CoinValue, GiftImage, num } from "../../components/coin";
import { FamilyScreen, SectionTitle } from "../../components/familyKit";
import { Sheet } from "../../components/shell";
import { Button, Card, Empty, ErrorView, Field, Loading, useToast } from "../../components/ui";
import { api, type AuctionFeed, type AuctionLot, type CabinetChild } from "../../lib/api";
import { useFamily } from "../../lib/family";
import { isoDate, longDate } from "../../lib/format";
import { c } from "../../lib/theme";
import { useLoad } from "../../lib/useLoad";

type Phase = "SOON" | "LIVE" | "SOLD" | "UNSOLD" | "GIVEN" | "CANCELLED";
const PHASE: Record<Phase, { label: string; fg: string; bg: string }> = {
  SOON: { label: "Kutilmoqda", fg: c.primary, bg: c.primarySoft },
  LIVE: { label: "Savdo ketyapti", fg: c.danger, bg: "#FEE2E2" },
  SOLD: { label: "Sotildi", fg: c.warning, bg: c.warningSoft },
  GIVEN: { label: "Topshirildi", fg: c.success, bg: c.successSoft },
  UNSOLD: { label: "Taklif bo'lmadi", fg: c.muted, bg: c.surface },
  CANCELLED: { label: "Bekor qilindi", fg: c.muted, bg: c.surface },
};
/** An open lot whose time is over waits for the server to close it, so it already counts as ended here. */
const phaseOf = (l: AuctionLot, now: number): Phase => (l.status !== "OPEN" ? l.status : now < Date.parse(l.startsAt) ? "SOON" : now < Date.parse(l.endsAt) ? "LIVE" : l.leader ? "SOLD" : "UNSOLD");

const two = (n: number) => String(n).padStart(2, "0");
function left(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000)),
    d = Math.floor(s / 86400),
    h = Math.floor((s % 86400) / 3600);
  if (d) return `${d} kun ${h} soat`;
  return h ? `${h}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${two(Math.floor(s / 60))}:${two(s % 60)}`;
}
/** School time (UTC+5), whatever the phone's zone is. */
function clock(iso: string) {
  const d = new Date(Date.parse(iso) + 5 * 3600000);
  return `${two(d.getUTCDate())}.${two(d.getUTCMonth() + 1)}, ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
}
const who = (p: { fullName: string; className: string | null }) => (p.className ? `${p.fullName}, ${p.className}` : p.fullName);

export default function AuctionScreen() {
  const toast = useToast();
  const [stamp, setStamp] = useState(0);
  return (
    <View style={{ flex: 1 }}>
      <FamilyScreen title="NIS auksion" refreshing={false} onRefresh={() => setStamp((n) => n + 1)}>
        {(child) => <Body key={child.id} child={child} stamp={stamp} toast={toast.show} />}
      </FamilyScreen>
      {toast.node}
    </View>
  );
}

function Body({ child, stamp, toast }: { child: CabinetChild; stamp: number; toast: (t: string, k?: "ok" | "error") => void }) {
  const fam = useFamily();
  const { data, error, reload } = useLoad<AuctionFeed>(`coins/auctions/${child.id}`);
  const shift = useRef(0);
  const [now, setNow] = useState(() => Date.now());
  const [bidding, setBidding] = useState<string | null>(null);
  useEffect(() => {
    if (stamp) void reload();
  }, [stamp, reload]);
  useEffect(() => {
    if (data) shift.current = Date.parse(data.now) - Date.now();
  }, [data]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() + shift.current), 500);
    return () => clearInterval(t);
  }, []);
  const live = !!data?.items.some((l) => phaseOf(l, now) === "LIVE" || (l.status === "OPEN" && Math.abs(Date.parse(l.startsAt) - now) < 60000));
  // Asks again only after the previous answer, and rests while the app is in the background.
  useEffect(() => {
    let on = true;
    let t: ReturnType<typeof setTimeout>;
    const next = () => {
      t = setTimeout(
        async () => {
          if (AppState.currentState === "active") await reload();
          if (on) next();
        },
        live ? 2500 : 20000,
      );
    };
    next();
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, [live, reload]);
  if (!data) return error ? <ErrorView message={error} onRetry={() => void reload()} /> : <Loading />;
  const open = data.items.filter((l) => l.status === "OPEN"),
    past = data.items.filter((l) => l.status !== "OPEN"),
    lot = data.items.find((l) => l.id === bidding);
  return (
    <>
      <View style={st.purse}>
        <View style={{ gap: 4 }}>
          <Text style={st.muted}>Akademik coin</Text>
          <CoinValue value={data.academic} size={20} />
        </View>
        <View style={{ gap: 4 }}>
          <Text style={st.muted}>Tizim coin</Text>
          <CoinValue kind="SYSTEM" value={data.system} size={20} />
        </View>
      </View>
      {open.length ? (
        open.map((l) => <LotCard key={l.id} lot={l} now={now} me={child.id} canBid={data.canBid} onBid={() => setBidding(l.id)} />)
      ) : (
        <Empty icon="hammer-outline" title="Hozir savdo yo'q" text="Yangi auksion e'lon qilinsa, shu yerda chiqadi." />
      )}
      {past.length ? <SectionTitle title="Tugagan savdolar" /> : null}
      {past.map((l) => (
        <Card key={l.id} style={{ gap: 8 }}>
          <View style={st.line}>
            <Text style={[st.strong, { flex: 1 }]}>{l.name}</Text>
            {l.leader ? <CoinValue value={l.price} /> : null}
          </View>
          <View style={st.line}>
            <Text style={[st.muted, { flex: 1 }]}>{l.leader ? (l.leader.id === child.id ? (data.canBid ? "Siz yutdingiz" : "Farzandingiz yutdi") : who(l.leader)) : longDate(isoDate(new Date(l.endsAt)))}</Text>
            <Pill phase={phaseOf(l, now)} />
          </View>
        </Card>
      ))}
      <Sheet visible={!!lot} title={lot?.name ?? ""} onClose={() => setBidding(null)}>
        {lot ? (
          <Bid
            key={lot.id}
            lot={lot}
            feed={data}
            me={child.id}
            live={phaseOf(lot, now) === "LIVE"}
            time={left(Date.parse(lot.endsAt) - now)}
            reload={reload}
            onDone={() => {
              setBidding(null);
              toast("Taklif qabul qilindi");
              void reload();
              fam.reloadCoins();
            }}
          />
        ) : null}
      </Sheet>
    </>
  );
}

function Pill({ phase }: { phase: Phase }) {
  const p = PHASE[phase];
  return (
    <View style={[st.pill, { backgroundColor: p.bg }]}>
      <Text style={{ color: p.fg, fontWeight: "700", fontSize: 13 }}>{p.label}</Text>
    </View>
  );
}

function LotCard({ lot: l, now, me, canBid, onBid }: { lot: AuctionLot; now: number; me: string; canBid: boolean; onBid: () => void }) {
  const phase = phaseOf(l, now),
    mine = l.leader?.id === me,
    rest = Date.parse(l.endsAt) - now;
  return (
    <View style={[st.lot, mine && { borderColor: c.success }]}>
      <GiftImage id={l.imageId} height={180} />
      <View style={{ padding: 14, gap: 10 }}>
        <View style={st.line}>
          <Pill phase={phase} />
          <Text style={[st.time, phase === "LIVE" && rest < 30000 && { color: c.danger }]}>{phase === "LIVE" ? left(rest) : phase === "SOON" ? clock(l.startsAt) : ""}</Text>
        </View>
        <Text style={st.name}>{l.name}</Text>
        {l.description ? <Text style={st.muted}>{l.description}</Text> : null}
        <View style={st.line}>
          <View style={{ gap: 2 }}>
            <Text style={st.muted}>{l.leader ? "Eng yuqori taklif" : "Boshlang'ich narx"}</Text>
            <CoinValue value={l.leader ? l.price : l.startPrice} size={22} />
          </View>
          <Text style={st.muted}>{l.bidCount} ta taklif</Text>
        </View>
        {l.leader ? <Text style={[st.strong, mine && { color: c.success }]}>{mine ? (canBid ? "Siz oldindasiz" : "Farzandingiz oldinda") : who(l.leader)}</Text> : null}
        {canBid && phase === "LIVE" ? <Button title={mine ? "Taklifingiz eng yuqori" : "Taklif berish"} disabled={mine} onPress={onBid} /> : null}
      </View>
    </View>
  );
}

function Bid({ lot, feed, me, live, time, reload, onDone }: { lot: AuctionLot; feed: AuctionFeed; me: string; live: boolean; time: string; reload: () => Promise<void>; onDone: () => void }) {
  const [amount, setAmount] = useState(String(lot.minBid));
  const [mix, setMix] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");
  const n = Number(amount) || 0,
    system = mix ? Math.min(Math.floor((n * feed.share) / 100), Math.max(0, feed.system)) : 0,
    academic = n - system;
  const problem = !live ? "Savdo tugadi" : lot.leader?.id === me ? "Taklifingiz eng yuqori" : n < lot.minBid ? `Kamida ${num(lot.minBid)} coin` : academic > feed.academic ? `Akademik coin yetmaydi: sizda ${num(feed.academic)}` : "";
  const send = async () => {
    setBusy(true);
    setFailed("");
    try {
      await api("coins/bid", { studentId: me, auctionId: lot.id, amount: n, system });
      onDone();
    } catch (e) {
      setFailed((e as Error).message);
      void reload();
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <View style={st.line}>
        <Text style={st.muted}>{lot.leader ? "Hozirgi taklif" : "Boshlang'ich narx"}</Text>
        <CoinValue value={lot.leader ? lot.price : lot.startPrice} />
      </View>
      {live ? (
        <View style={st.line}>
          <Text style={st.muted}>Tugashiga</Text>
          <Text style={st.time}>{time}</Text>
        </View>
      ) : null}
      <Field label="Taklifingiz" keyboardType="number-pad" value={amount} onChangeText={(v) => setAmount(v.replace(/\D/g, "").slice(0, 7))} />
      <View style={{ flexDirection: "row", gap: 8 }}>
        {[0, 2, 5].map((k) => lot.minBid + k * lot.step).map((v) => (
          <Button key={v} title={num(v)} variant={v === n ? "primary" : "outline"} onPress={() => setAmount(String(v))} style={{ flex: 1 }} />
        ))}
      </View>
      {feed.share > 0 ? (
        <View style={st.line}>
          <Text style={[st.muted, { flex: 1 }]}>Tizim coindan ham olinsin (narxning {feed.share}% igacha)</Text>
          <Switch accessibilityLabel="Tizim coindan ham olinsin" value={mix} onValueChange={setMix} trackColor={{ true: c.primary, false: c.border }} />
        </View>
      ) : null}
      <View style={st.line}>
        <Text style={st.muted}>Yechiladi</Text>
        <View style={{ flexDirection: "row", gap: 12 }}>
          <CoinValue value={academic} />
          {mix ? <CoinValue kind="SYSTEM" value={system} /> : null}
        </View>
      </View>
      <Text style={st.muted}>Kimdir yuqori taklif bersa, coin darhol qaytadi.</Text>
      {problem || failed ? <Text style={{ color: c.danger, fontWeight: "600" }}>{problem || failed}</Text> : null}
      <Button title={`${num(n)} coin taklif qilish`} busy={busy} disabled={!!problem} onPress={() => void send()} />
    </>
  );
}

const st = StyleSheet.create({
  purse: { flexDirection: "row", justifyContent: "space-around", backgroundColor: c.card, borderRadius: 16, borderWidth: 1, borderColor: c.border, padding: 14 },
  lot: { backgroundColor: c.card, borderRadius: 16, borderWidth: 1, borderColor: c.border, overflow: "hidden" },
  line: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 },
  name: { fontSize: 18, fontWeight: "800", color: c.fg },
  strong: { fontSize: 16, fontWeight: "700", color: c.fg },
  muted: { fontSize: 14, color: c.muted, lineHeight: 20 },
  time: { fontSize: 16, fontWeight: "800", color: c.fg, fontVariant: ["tabular-nums"] },
  pill: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
});
