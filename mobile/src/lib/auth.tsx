import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { api, configure, normalizeServer, setUnauthorizedHandler, type User } from "./api";
import { storage } from "./storage";

const K_SERVER = "edunis.server";
const K_TOKEN = "edunis.token";
const APP_ROLES = ["TEACHER", "PARENT", "STUDENT"];
/** Parents and students share the family cabinet; teachers get the journal. */
export const isFamily = (role?: string | null) => role === "PARENT" || role === "STUDENT";
/** In the browser (app.cybertron.uz) the API is on the same site, so the page's own origin is the server. */
export const SAME_ORIGIN = Platform.OS === "web" && typeof location !== "undefined" && location.protocol === "https:";
/** Default school server: the page's origin on the web, else app.json → expo.extra.apiUrl. */
export const DEFAULT_SERVER = SAME_ORIGIN ? location.origin : String((Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl ?? "");

type Auth = {
  ready: boolean;
  user: User | null;
  server: string;
  signIn: (server: string, phone: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Name to greet on the brand screen right after a sign-in; cleared after a moment. */
  greeting: string | null;
};
const Ctx = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [server, setServer] = useState(DEFAULT_SERVER);
  const [greeting, setGreeting] = useState<string | null>(null);
  useEffect(() => {
    if (!greeting) return;
    const t = setTimeout(() => setGreeting(null), 1400);
    return () => clearTimeout(t);
  }, [greeting]);

  const clear = useCallback(async () => {
    await storage.remove(K_TOKEN);
    configure(server, null);
    setUser(null);
  }, [server]);

  useEffect(() => {
    setUnauthorizedHandler(() => void clear());
    return () => setUnauthorizedHandler(null);
  }, [clear]);

  useEffect(() => {
    (async () => {
      const s = SAME_ORIGIN ? DEFAULT_SERVER : (await storage.get(K_SERVER)) || DEFAULT_SERVER;
      const t = await storage.get(K_TOKEN);
      setServer(s);
      configure(s, t);
      if (t) {
        try {
          setUser(await api<User>("auth/me"));
        } catch {
          // Offline or expired: the sign-in screen shows; a valid token stays for the next start.
        }
      }
      setReady(true);
    })();
  }, []);

  const signIn = useCallback(async (rawServer: string, phone: string, password: string) => {
    const s = normalizeServer(rawServer);
    if (!s) throw new Error("Maktab server manzilini kiriting");
    configure(s, null);
    const r = await api<{ token: string; user: User }>("auth/mobile/login", { phone, password });
    configure(s, r.token);
    // One app for three audiences: the role decides which section opens after sign-in.
    if (!APP_ROLES.includes(r.user.role)) {
      await api("auth/logout", {}).catch(() => undefined);
      configure(s, null);
      throw new Error("Ilova o'qituvchi, ota-ona va o'quvchilar uchun. Ma'muriyat web-saytdan foydalanadi.");
    }
    await storage.set(K_SERVER, s);
    await storage.set(K_TOKEN, r.token);
    setServer(s);
    setGreeting(r.user.name);
    setUser(r.user);
  }, []);

  const signOut = useCallback(async () => {
    await api("auth/logout", {}).catch(() => undefined);
    await clear();
  }, [clear]);

  const value = useMemo(() => ({ ready, user, server, signIn, signOut, greeting }), [ready, user, server, signIn, signOut, greeting]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("AuthProvider missing");
  return v;
}
