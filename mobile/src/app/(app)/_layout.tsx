import { Stack } from "expo-router";
import { c } from "../../lib/theme";

/** Main sections. Navigation between them goes through the side menu (components/shell.tsx). */
export default function AppSections() {
  return <Stack screenOptions={{ headerShown: false, animation: "fade", contentStyle: { backgroundColor: c.bg } }} />;
}
