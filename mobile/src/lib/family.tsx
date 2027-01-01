import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { CabinetChild, CabinetChildren } from "./api";
import { storage } from "./storage";
import { useLoad } from "./useLoad";

const K_CHILD = "edunis.child";

type Family = {
  role: "PARENT" | "STUDENT";
  parent: boolean;
  maxMark: number;
  children: CabinetChild[];
  child: CabinetChild | null;
  pick: (id: string) => void;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  /** Coin balances for the top bar; only a pupil has one there. */
  coins: { academic: number; system: number } | null;
  reloadCoins: () => void;
};
const Ctx = createContext<Family | null>(null);

/**
 * The linked students of a parent (or the student themself) and the one on screen.
 * A parent with several children switches between them; the choice survives restarts.
 */
export function FamilyProvider({ children: nodes }: { children: ReactNode }) {
  const { data, error, loading, reload } = useLoad<CabinetChildren>("cabinet/children");
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    void storage.get(K_CHILD).then((v) => setPicked(v));
  }, []);
  const pick = useCallback((id: string) => {
    setPicked(id);
    void storage.set(K_CHILD, id);
  }, []);
  const pupil = data?.role === "STUDENT" ? data.items[0]?.id : undefined;
  const { data: wallet, reload: loadCoins } = useLoad<{ academic: number; system: number }>(pupil ? `coins/balance/${pupil}` : null);
  const coins = wallet ?? null;
  const reloadCoins = useCallback(() => void loadCoins(), [loadCoins]);
  const value = useMemo<Family>(() => {
    const items = data?.items ?? [];
    return {
      role: data?.role ?? "PARENT",
      parent: (data?.role ?? "PARENT") === "PARENT",
      maxMark: data?.maxMark ?? 5,
      children: items,
      child: items.find((c) => c.id === picked) ?? items[0] ?? null,
      pick,
      loading,
      error,
      reload,
      coins,
      reloadCoins,
    };
  }, [data, picked, pick, loading, error, reload, coins, reloadCoins]);
  return <Ctx.Provider value={value}>{nodes}</Ctx.Provider>;
}

export function useFamily() {
  const v = useContext(Ctx);
  if (!v) throw new Error("FamilyProvider missing");
  return v;
}

/** "1 250 000 so'm" */
export const money = (n: number) => `${n < 0 ? "−" : ""}${String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} so'm`;
