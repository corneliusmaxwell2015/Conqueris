import { useState, useEffect } from "react";
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, Image, ActivityIndicator,
  Alert, Linking, Platform, AppState,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as WebBrowser from "expo-web-browser";
import { api, COLORS, SENSEI_AVATAR } from "@/src/api";
import { useAuth } from "@/src/auth";

type Tier = "free" | "pro" | "elite";

const FEATURES: Record<Tier, string[]> = {
  free: [
    "Browse fighter database (10+ legends)",
    "Manual video markers & stopwatch",
    "Basic fight history log",
  ],
  pro: [
    "Everything in FREE",
    "Unlimited AI Style Coach (Gemini 2.5)",
    "AI Vision Video Analysis",
    "All marker event types",
    "Cloud video storage",
  ],
  elite: [
    "Everything in PRO",
    "Transformation tracker w/ AI photo analysis",
    "Priority AI compute (faster Sensei)",
    "Custom 6-week fight camp drills",
    "Early access to new features",
  ],
};

export default function PaywallScreen() {
  const router = useRouter();
  const { user, refresh } = useAuth();
  const [status, setStatus] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [activeSession, setActiveSession] = useState<string | null>(null);

  const loadStatus = async () => {
    try {
      const s = await api.billingStatus();
      setStatus(s);
    } catch {}
  };

  useEffect(() => { loadStatus(); }, []);

  // Poll after returning from Stripe
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active" && activeSession) poll();
    });
    return () => sub.remove();
  }, [activeSession]);

  const poll = async () => {
    if (!activeSession) return;
    setBusy(true);
    try {
      const r = await api.billingCheckoutStatus(activeSession);
      if (r.payment_status === "paid" && r.tier_applied) {
        await refresh();
        await loadStatus();
        setActiveSession(null);
        Alert.alert("Unlocked", `Welcome to ${r.user.tier?.toUpperCase()}!`);
        setBusy(false);
        return;
      }
      // DEV MODE FALLBACK: when running against Emergent test Stripe proxy, real webhooks
      // don't fire and Stripe retrieve isn't supported. Manually mark as paid for testing.
      try {
        const dev = await api.billingDevSimulatePaid(activeSession);
        if (dev.applied || dev.already_complete) {
          await refresh();
          await loadStatus();
          setActiveSession(null);
          Alert.alert("Unlocked (Test Mode)", `Welcome to ${dev.user.tier?.toUpperCase()}! In production with real Stripe keys, this happens automatically via webhook.`);
        }
      } catch {
        // 403 — real Stripe key is set, dev simulate disabled. Tier will be applied by real webhook.
      }
    } catch {}
    setBusy(false);
  };

  const subscribe = async (tier: "pro" | "elite") => {
    setBusy(true);
    try {
      const { url, session_id } = await api.billingCheckout(tier);
      setActiveSession(session_id);
      // Open Stripe checkout in system browser
      if (Platform.OS === "web") {
        window.open(url, "_blank");
      } else {
        await WebBrowser.openBrowserAsync(url);
      }
      // After user returns, poll once
      setTimeout(poll, 500);
    } catch (e: any) {
      Alert.alert("Checkout error", e.message);
    } finally {
      setBusy(false);
    }
  };

  const currentTier = (user?.tier || "free") as Tier;
  const pricing = status?.pricing || { pro: { amount: 14.99 }, elite: { amount: 39.99 } };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <View style={styles.topbar}>
          <TouchableOpacity testID="paywall-back" onPress={() => router.back()}>
            <Ionicons name="chevron-back" size={26} color={COLORS.text} />
          </TouchableOpacity>
          <Text style={styles.topTitle}>UNLOCK FORGE</Text>
          <TouchableOpacity testID="restore-btn" onPress={poll} disabled={busy}>
            <Text style={styles.restoreText}>RESTORE</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.senseiHero}>
          <Image source={{ uri: SENSEI_AVATAR }} style={styles.senseiImg} />
          <Text style={styles.senseiTitle}>SHARPEN YOUR EDGE</Text>
          <Text style={styles.senseiSub}>
            "A free fighter survives. A PRO fighter strategizes. An ELITE fighter dominates."
          </Text>
          <View style={styles.currentBadge}>
            <Text style={styles.currentBadgeText}>YOUR PLAN: {currentTier.toUpperCase()}</Text>
            {status?.days_remaining != null && (
              <Text style={styles.daysText}> · {status.days_remaining}d LEFT</Text>
            )}
          </View>
        </View>

        <TierCard
          name="FREE"
          price="$0"
          features={FEATURES.free}
          highlight={false}
          current={currentTier === "free"}
          ctaLabel={currentTier === "free" ? "CURRENT PLAN" : "DOWNGRADE"}
          onPress={() => {}}
          disabled
          testIDPrefix="free"
        />
        <TierCard
          name="PRO"
          price={`$${pricing.pro.amount} / 30d`}
          features={FEATURES.pro}
          highlight
          current={currentTier === "pro"}
          ctaLabel={currentTier === "pro" ? "ACTIVE" : "GO PRO"}
          onPress={() => subscribe("pro")}
          disabled={busy || currentTier === "pro"}
          testIDPrefix="pro"
        />
        <TierCard
          name="ELITE"
          price={`$${pricing.elite.amount} / 30d`}
          features={FEATURES.elite}
          highlight={false}
          gold
          current={currentTier === "elite"}
          ctaLabel={currentTier === "elite" ? "ACTIVE" : "GO ELITE"}
          onPress={() => subscribe("elite")}
          disabled={busy || currentTier === "elite"}
          testIDPrefix="elite"
        />

        {busy && (
          <View style={{ flexDirection: "row", justifyContent: "center", marginTop: 12, gap: 8 }}>
            <ActivityIndicator color={COLORS.primary} />
            <Text style={{ color: COLORS.textMuted, fontSize: 12 }}>
              {activeSession ? "Waiting for payment..." : "Processing..."}
            </Text>
          </View>
        )}

        <Text style={styles.legal}>
          Payments processed securely by Stripe. Each tier grants 30 days of premium access.
          Manage or cancel anytime from your Profile.{"\n\n"}
          ⚠️ TEST MODE — using a test card (4242 4242 4242 4242, any future expiry, any CVC). After payment, hit RESTORE to apply your tier. Real charges only happen with a live Stripe key.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function TierCard(props: {
  name: string;
  price: string;
  features: string[];
  highlight?: boolean;
  gold?: boolean;
  current?: boolean;
  ctaLabel: string;
  onPress: () => void;
  disabled?: boolean;
  testIDPrefix: string;
}) {
  const accent = props.gold ? "#FFD700" : props.highlight ? COLORS.primary : COLORS.border;
  return (
    <View style={[styles.tierCard, { borderColor: accent, borderWidth: props.highlight || props.gold ? 2 : 1 }]} testID={`tier-${props.testIDPrefix}`}>
      {props.highlight && (
        <View style={[styles.badge, { backgroundColor: COLORS.primary }]}>
          <Text style={styles.badgeText}>MOST POPULAR</Text>
        </View>
      )}
      {props.gold && (
        <View style={[styles.badge, { backgroundColor: "#FFD700" }]}>
          <Text style={[styles.badgeText, { color: "#000" }]}>ELITE</Text>
        </View>
      )}
      <Text style={styles.tierName}>{props.name}</Text>
      <Text style={styles.tierPrice}>{props.price}</Text>
      <View style={{ marginTop: 12 }}>
        {props.features.map((f) => (
          <View key={f} style={styles.featureRow}>
            <Ionicons name="checkmark" size={16} color={accent} />
            <Text style={styles.featureText}>{f}</Text>
          </View>
        ))}
      </View>
      <TouchableOpacity
        testID={`${props.testIDPrefix}-subscribe-btn`}
        disabled={props.disabled}
        onPress={props.onPress}
        style={[
          styles.cta,
          { backgroundColor: props.current ? COLORS.success : accent, opacity: props.disabled ? 0.5 : 1 },
        ]}
      >
        <Text style={[styles.ctaText, props.gold && !props.current && { color: "#000" }]}>{props.ctaLabel}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  topbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingBottom: 8 },
  topTitle: { color: COLORS.text, fontSize: 18, fontWeight: "900", letterSpacing: 3 },
  restoreText: { color: COLORS.secondary, fontSize: 11, fontWeight: "900", letterSpacing: 1.5 },
  senseiHero: { alignItems: "center", padding: 16, marginBottom: 12, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  senseiImg: { width: 88, height: 120, borderWidth: 2, borderColor: COLORS.primary },
  senseiTitle: { color: COLORS.text, fontSize: 22, fontWeight: "900", letterSpacing: 2, marginTop: 12 },
  senseiSub: { color: COLORS.textMuted, fontSize: 13, fontStyle: "italic", textAlign: "center", marginTop: 8, lineHeight: 19 },
  currentBadge: { flexDirection: "row", marginTop: 12, backgroundColor: COLORS.surfaceElevated, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: COLORS.border },
  currentBadgeText: { color: COLORS.primary, fontSize: 10, fontWeight: "900", letterSpacing: 2 },
  daysText: { color: COLORS.textMuted, fontSize: 10, fontWeight: "900" },
  tierCard: { backgroundColor: COLORS.surface, padding: 18, marginBottom: 12 },
  badge: { alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 3, marginBottom: 10 },
  badgeText: { color: "#fff", fontSize: 9, fontWeight: "900", letterSpacing: 2 },
  tierName: { color: COLORS.text, fontSize: 24, fontWeight: "900", letterSpacing: 2 },
  tierPrice: { color: COLORS.primary, fontSize: 20, fontWeight: "900", marginTop: 4 },
  featureRow: { flexDirection: "row", alignItems: "center", marginBottom: 6, gap: 8 },
  featureText: { color: COLORS.text, fontSize: 13, flex: 1 },
  cta: { padding: 14, alignItems: "center", marginTop: 14 },
  ctaText: { color: "#fff", fontWeight: "900", letterSpacing: 2, fontSize: 14 },
  legal: { color: COLORS.textMuted, fontSize: 10, textAlign: "center", marginTop: 20, lineHeight: 16 },
});
