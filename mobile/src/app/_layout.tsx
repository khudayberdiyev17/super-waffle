import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider, isFamily, useAuth } from "../lib/auth";
import { Hello } from "../components/hello";
import { DrawerProvider } from "../components/shell";
import { c } from "../lib/theme";

function Routes() {
  const { ready, user, greeting } = useAuth();
  // Brand screen while the saved session is restored, then a short "Salom, …" after signing in.
  if (!ready) return <Hello />;
  if (greeting) return <Hello name={greeting} />;
  const family = isFamily(user?.role);
  const teacher = user?.role === "TEACHER";
  // Every screen draws its own coloured AppBar, so the native header stays hidden.
  // The signed-in role picks the section: teachers get the journal, parents and students the family cabinet.
  return (
    <DrawerProvider>
      <StatusBar style={user ? "light" : "dark"} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, animation: "slide_from_right" }}>
        <Stack.Protected guard={family}>
          <Stack.Screen name="family" options={{ animation: "fade" }} />
        </Stack.Protected>
        <Stack.Protected guard={teacher}>
          <Stack.Screen name="(app)" options={{ animation: "fade" }} />
          <Stack.Screen name="lesson/[slotId]" />
          <Stack.Screen name="journal/[id]" />
          <Stack.Screen name="assessment/[id]" />
          <Stack.Screen name="assessment/new" />
          <Stack.Screen name="task/[id]" />
        </Stack.Protected>
        <Stack.Protected guard={!!user}>
          <Stack.Screen name="password" />
        </Stack.Protected>
        <Stack.Protected guard={!user}>
          <Stack.Screen name="login" />
        </Stack.Protected>
      </Stack>
    </DrawerProvider>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <Routes />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
