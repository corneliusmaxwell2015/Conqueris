import { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ImageBackground,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
  ActivityIndicator,
} from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "@/src/auth";
import { COLORS } from "@/src/api";
import { LinearGradient } from "expo-linear-gradient";

export default function AuthScreen() {
  const router = useRouter();
  const { login, register } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!email || !password || (mode === "register" && !displayName)) {
      Alert.alert("Missing fields", "Fill in all required fields");
      return;
    }
    setBusy(true);
    try {
      if (mode === "login") await login(email.trim(), password);
      else await register(email.trim(), password, displayName.trim());
      router.replace("/(tabs)");
    } catch (e: any) {
      Alert.alert("Error", e.message || "Auth failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ImageBackground
      source={{ uri: "https://static.prod-images.emergentagent.com/jobs/9fb67587-8a4f-4882-973e-33c0ede1717e/images/76241c7c5bf284ba6acac0e5b48233c97422a5ad127fefbc4136b8818af2944b.png" }}
      style={styles.bg}
      resizeMode="cover"
    >
      <LinearGradient colors={["rgba(10,10,10,0.4)", "rgba(10,10,10,0.95)"]} style={StyleSheet.absoluteFill} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.brand}>
            <Text style={styles.logo}>🥊</Text>
            <Text style={styles.title}>FIGHTFORGE</Text>
            <Text style={styles.tagline}>AI · FIGHT INTELLIGENCE</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.heading}>{mode === "login" ? "ENTER THE FORGE" : "JOIN THE FORGE"}</Text>

            {mode === "register" && (
              <TextInput
                testID="auth-display-name"
                placeholder="Fight name"
                placeholderTextColor={COLORS.textMuted}
                value={displayName}
                onChangeText={setDisplayName}
                style={styles.input}
                autoCapitalize="words"
              />
            )}
            <TextInput
              testID="auth-email"
              placeholder="Email"
              placeholderTextColor={COLORS.textMuted}
              value={email}
              onChangeText={setEmail}
              style={styles.input}
              autoCapitalize="none"
              keyboardType="email-address"
            />
            <TextInput
              testID="auth-password"
              placeholder="Password"
              placeholderTextColor={COLORS.textMuted}
              value={password}
              onChangeText={setPassword}
              style={styles.input}
              secureTextEntry
            />

            <TouchableOpacity testID="auth-submit-btn" onPress={submit} style={styles.primaryBtn} disabled={busy}>
              {busy ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryBtnText}>{mode === "login" ? "STEP INTO RING" : "FORGE PROFILE"}</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              testID="auth-toggle-mode"
              onPress={() => setMode(mode === "login" ? "register" : "login")}
              style={styles.toggleBtn}
            >
              <Text style={styles.toggleText}>
                {mode === "login" ? "New fighter? Create profile" : "Already a fighter? Log in"}
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  bg: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { flexGrow: 1, justifyContent: "center", padding: 24 },
  brand: { alignItems: "center", marginBottom: 32 },
  logo: { fontSize: 56, marginBottom: 8 },
  title: { color: COLORS.text, fontSize: 38, fontWeight: "900", letterSpacing: 4 },
  tagline: { color: COLORS.primary, fontSize: 11, fontWeight: "700", letterSpacing: 3, marginTop: 4 },
  card: {
    backgroundColor: "rgba(18,18,18,0.92)",
    padding: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  heading: { color: COLORS.text, fontSize: 20, fontWeight: "900", letterSpacing: 2, marginBottom: 20, textAlign: "center" },
  input: {
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    color: COLORS.text,
    padding: 14,
    marginBottom: 12,
    fontSize: 15,
  },
  primaryBtn: { backgroundColor: COLORS.primary, padding: 16, alignItems: "center", marginTop: 8 },
  primaryBtnText: { color: "#fff", fontWeight: "900", letterSpacing: 2, fontSize: 14 },
  toggleBtn: { padding: 12, alignItems: "center", marginTop: 8 },
  toggleText: { color: COLORS.textMuted, fontSize: 13 },
});
