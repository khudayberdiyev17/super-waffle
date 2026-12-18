import { Stack } from "expo-router";
import { FamilyProvider } from "../../lib/family";
import { c } from "../../lib/theme";

/** Parent and student cabinet. Sections are switched from the side menu (components/shell.tsx). */
export default function FamilyLayout() {
  return (
    <FamilyProvider>
      <Stack screenOptions={{ headerShown: false, animation: "fade", contentStyle: { backgroundColor: c.bg } }} />
    </FamilyProvider>
  );
}
