/** NIS GAME in the dashboard: the pupil's door to the game page, and the administrator's settings. */
import { useState } from "react";
import { Alert, Box, Button, FormControlLabel, InputAdornment, Paper, Stack, Switch, TextField, Typography } from "@mui/material";
import SportsEsportsOutlined from "@mui/icons-material/SportsEsportsOutlined";
import { post } from "../api";
import { useAction, useLoad } from "../kit";
import { Section } from "../ui";
import { tokens } from "../theme";

export function CabinetGamePage() {
  const { busy, error, run } = useAction();
  return (
    <Paper variant="outlined" sx={{ p: { xs: 3, sm: 5 }, bgcolor: "#0E7C86", color: "#fff", textAlign: "center" }}>
      <SportsEsportsOutlined sx={{ fontSize: 64, color: "#FFD75E" }} />
      <Typography component="h1" sx={{ fontFamily: tokens.heading, fontWeight: 800, fontSize: "2rem" }}>NIS GAME</Typography>
      <Typography sx={{ maxWidth: 460, mx: "auto", my: 2 }}>Qal’angni qur, konlardan oltin yig‘, devor bilan o‘ra. Maktabda olgan coinlaring o‘yinda oltinga aylanadi. Dars vaqtida va kechasi o‘yin yopiq.</Typography>
      {error && <Alert severity="error" sx={{ mb: 2, textAlign: "left" }}>{error}</Alert>}
      <Button size="large" variant="contained" color="secondary" disabled={busy} onClick={() => void run(async () => window.location.assign((await post("game/ticket", {})).path))}>O‘ynash</Button>
    </Paper>
  );
}

type Rules = { enabled: boolean; lessonLock: boolean; dailyMinutes: number; goldPerCoin: number; monthlyCap: number; dailyAttacks: number; seasonPrize: number };
const NUMS = ["dailyMinutes", "goldPerCoin", "monthlyCap", "dailyAttacks", "seasonPrize"] as const;
type Num = (typeof NUMS)[number];
type Info = { rules: Rules; players: number; today: number; battles: number };
export function GameRules({ manage }: { manage: boolean }) {
  const { data, error, reload } = useLoad<Info>("coins/admin/game");
  if (error) return <Alert severity="error">{error}</Alert>;
  if (!data) return null;
  return <RulesForm key={JSON.stringify(data.rules)} data={data} manage={manage} onSaved={() => void reload()} />;
}
function RulesForm({ data, manage, onSaved }: { data: Info; manage: boolean; onSaved: () => void }) {
  const [v, setV] = useState({ enabled: data.rules.enabled, lessonLock: data.rules.lessonLock, ...(Object.fromEntries(NUMS.map((k) => [k, String(data.rules[k])])) as Record<Num, string>) });
  const { busy, error, run } = useAction();
  const num = (k: Num, label: string, unit: string, hint: string) => (
    <TextField label={label} value={v[k]} disabled={!manage} required helperText={hint} onChange={(e) => setV({ ...v, [k]: e.target.value.replace(/\D/g, "").slice(0, 4) })} slotProps={{ htmlInput: { inputMode: "numeric" }, input: { endAdornment: <InputAdornment position="end">{unit}</InputAdornment> } }} />
  );
  return (
    <Section title="NIS GAME sozlamalari" subtitle={`O‘ynagan o‘quvchilar: ${data.players}, bugun: ${data.today}, bugungi hujumlar: ${data.battles}`}>
      <form onSubmit={(e) => { e.preventDefault(); void run(async () => { await post("coins/admin/game", { enabled: v.enabled, lessonLock: v.lessonLock, ...Object.fromEntries(NUMS.map((k) => [k, Number(v[k])])) }); onSaved(); }, "Sozlamalar saqlandi"); }}>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Stack sx={{ mb: 2 }}>
          <FormControlLabel control={<Switch checked={v.enabled} disabled={!manage} onChange={(e) => setV({ ...v, enabled: e.target.checked })} />} label="O‘yin ochiq" />
          <FormControlLabel control={<Switch checked={v.lessonLock} disabled={!manage} onChange={(e) => setV({ ...v, lessonLock: e.target.checked })} />} label="Dars vaqtida yopilsin (o‘quvchining birinchi darsidan oxirgisigacha)" />
        </Stack>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" }, gap: 2 }}>
          {num("dailyMinutes", "Kuniga o‘yin vaqti", "daqiqa", "Tungi 22:00 dan 07:00 gacha doim yopiq")}
          {num("goldPerCoin", "1 coin narxi", "oltin", "O‘yindagi oltinga almashish kursi")}
          {num("monthlyCap", "O‘yindan qaytadigan coin", "oyiga", "Oylik oltinning 5 foizi, ko‘pi bilan shuncha")}
          {num("dailyAttacks", "Kuniga hujum", "marta", "0 bo‘lsa, hujum yopiq")}
          {num("seasonPrize", "Oylik turnir: 1-o‘rin", "coin", "2-o‘rin 70%, 3-o‘rin 50%. Ligalar: Kumush 10%, Oltin 25%, Olmos 50%")}
        </Box>
        {manage && <Stack direction="row" justifyContent="flex-end" sx={{ pt: 2 }}><Button type="submit" variant="contained" disabled={busy}>Saqlash</Button></Stack>}
      </form>
    </Section>
  );
}
