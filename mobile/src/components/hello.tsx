import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";

export const BRAND_BG = "#012049";
const mark = require("../../assets/brand.png");

/**
 * Brand screen shown while the app restores the session, and as a short "Salom" after sign-in.
 * The mark breathes and three dots pulse, so a slow school network still reads as "working".
 */
export function Hello({ name }: { name?: string | null }) {
  const scale = useRef(new Animated.Value(0.86)).current;
  const fade = useRef(new Animated.Value(0)).current;
  const dots = useRef([0, 1, 2].map(() => new Animated.Value(0.3))).current;
  useEffect(() => {
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, friction: 6, tension: 60, useNativeDriver: true }),
      Animated.timing(fade, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]).start();
    const loop = Animated.loop(
      Animated.stagger(
        160,
        dots.map((d) =>
          Animated.sequence([
            Animated.timing(d, { toValue: 1, duration: 320, useNativeDriver: true }),
            Animated.timing(d, { toValue: 0.3, duration: 320, useNativeDriver: true }),
          ]),
        ),
      ),
    );
    loop.start();
    return () => loop.stop();
  }, [scale, fade, dots]);
  const first = name?.trim().split(/\s+/).slice(-1)[0];
  return (
    <View style={st.root} accessibilityRole="progressbar" accessibilityLabel={first ? `Salom, ${first}` : "Yuklanmoqda"}>
      <StatusBar style="light" />
      <Animated.Image source={mark} style={[st.mark, { opacity: fade, transform: [{ scale }] }]} resizeMode="contain" />
      <Animated.View style={{ opacity: fade, alignItems: "center" }}>
        <Text style={st.brand}>
          Edu<Text style={{ color: "#3B82F6" }}>NIS</Text>
        </Text>
        <Text style={st.tag}>NIS AI MAKTABI</Text>
        {first ? <Text style={st.hello}>Salom, {first}!</Text> : null}
      </Animated.View>
      <View style={st.dots}>
        {dots.map((d, i) => (
          <Animated.View key={i} style={[st.dot, { opacity: d }]} />
        ))}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: BRAND_BG, alignItems: "center", justifyContent: "center", padding: 24 },
  mark: { width: 132, height: 132, borderRadius: 30 },
  brand: { color: "#fff", fontSize: 34, fontWeight: "800", letterSpacing: -0.5, marginTop: 20 },
  tag: { color: "#93A4C3", fontSize: 12, fontWeight: "700", letterSpacing: 3, marginTop: 4 },
  hello: { color: "#fff", fontSize: 20, fontWeight: "700", marginTop: 28 },
  dots: { flexDirection: "row", gap: 8, position: "absolute", bottom: 72 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#60A5FA" },
});
