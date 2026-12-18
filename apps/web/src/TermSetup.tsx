import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { api, post } from "./api";
export function TermSetup({ yearId }: { yearId: string }) {
  const [terms, setTerms] = useState<{ startsOn: string; endsOn: string }[]>(
      [],
    ),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [saved, setSaved] = useState(false);
  useEffect(() => {
    let live = true;
    api("learning/terms?yearId=" + encodeURIComponent(yearId))
      .then(
        (data) =>
          live &&
          setTerms(
            [1, 2, 3, 4].map((n) => ({
              startsOn:
                data
                  .find((t: { number: number }) => t.number === n)
                  ?.startsOn.slice(0, 10) || "",
              endsOn:
                data
                  .find((t: { number: number }) => t.number === n)
                  ?.endsOn.slice(0, 10) || "",
            })),
          ),
      )
      .catch((e) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [yearId]);
  return (
    <Paper variant="outlined" sx={{ p: 3 }}>
      <Typography variant="h6">4 chorak sanalari</Typography>
      <Typography color="text.secondary">
        Baholash boshlangach sanalar qulflanadi.
      </Typography>
      {error && <Alert severity="error">{error}</Alert>}
      {saved && <Alert severity="success">Choraklar saqlandi.</Alert>}
      <Box
        component="form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          setSaved(false);
          try {
            await post("learning/terms", { yearId, terms });
            setSaved(true);
          } catch (e) {
            setError(e instanceof Error ? e.message : "Xato");
          } finally {
            setBusy(false);
          }
        }}
      >
        {terms.map((t, i) => (
          <Stack
            key={i}
            direction={{ xs: "column", sm: "row" }}
            spacing={1}
            sx={{ my: 2 }}
          >
            <Typography>{i + 1}-chorak</Typography>
            {(["startsOn", "endsOn"] as const).map((k) => (
              <TextField
                key={k}
                label={k === "startsOn" ? "Boshlanish" : "Tugash"}
                type="date"
                value={t[k]}
                required
                onChange={(e) => {
                  setSaved(false);
                  setTerms((v) =>
                    v.map((r, j) =>
                      j === i ? { ...r, [k]: e.target.value } : r,
                    ),
                  );
                }}
                slotProps={{ inputLabel: { shrink: true } }}
              />
            ))}
          </Stack>
        ))}
        <Button type="submit" disabled={busy || terms.length !== 4}>
          Choraklarni saqlash
        </Button>
      </Box>
    </Paper>
  );
}
