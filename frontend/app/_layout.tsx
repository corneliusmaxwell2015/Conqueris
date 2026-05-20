import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { AuthProvider } from "@/src/auth";
import { SafeAreaProvider } from "react-native-safe-area-context";

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "#0A0A0A" } }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="auth" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="fighter/[id]" />
          <Stack.Screen name="video/[id]" />
          <Stack.Screen name="paywall" options={{ presentation: "modal" }} />
          <Stack.Screen name="forge" />
        </Stack>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
