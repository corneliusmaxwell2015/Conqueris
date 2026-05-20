import { useState, useEffect, useCallback } from "react";
import {
  View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, Alert, KeyboardAvoidingView, Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useAuth } from "@/src/auth";
import { api, COLORS, FightResult, TransformationLog } from "@/src/api";

export default function ProfileTab() {
  const { user, refresh, logout } = useAuth();
  const router = useRouter();
  const [stance, setStance] = useState(user?.stance || "");
  const [weight, setWeight] = useState(user?.current_weight_lbs?.toString() || "");
  const [target, setTarget] = useState(user?.target_weight_lbs?.toString() || "");
  const [height, setHeight] = useState(user?.height_in?.toString() || "");
  const [reach, setReach] = useState(user?.reach_in?.toString() || "");

  const [opponent, setOpponent] = useState("");
  const [outcome, setOutcome] = useState("WIN_KO");
  const [fights, setFights] = useState<FightResult[]>([]);
  const [logs, setLogs] = useState<TransformationLog[]>([]);
  const [logWeight, setLogWeight] = useState("");

  const reload = async () => {
    try {
      const [f, l] = await Promise.all([api.listFightResults(), api.listTransformation()]);
      setFights(f);
      setLogs(l);
    } catch {}
  };

  useFocusEffect(useCallback(() => { reload(); }, []));

  useEffect(() => {
    setStance(user?.stance || "");
    setWeight(user?.current_weight_lbs?.toString() || "");
    setTarget(user?.target_weight_lbs?.toString() || "");
    setHeight(user?.height_in?.toString() || "");
    setReach(user?.reach_in?.toString() || "");
  }, [user]);

  const saveProfile = async () => {
    try {
      await api.updateMe({
        stance: stance || null,
        current_weight_lbs: weight ? parseFloat(weight) : null,
        target_weight_lbs: target ? parseFloat(target) : null,
        height_in: height ? parseFloat(height) : null,
        reach_in: reach ? parseFloat(reach) : null,
      } as any);
      await refresh();
      Alert.alert("Saved", "Profile updated");
    } catch (e: any) {
      Alert.alert("Error", e.message);
    }
  };

  const addFight = async () => {
    if (!opponent) return Alert.alert("Missing", "Enter opponent name");
    try {
      await api.addFightResult({
        opponent_name: opponent,
        bout_date: new Date().toISOString().slice(0, 10),
        outcome: outcome as any,
        round_stoppage: null,
        notes: null,
      });
      setOpponent("");
      await reload();
    } catch (e: any) {
      Alert.alert("Error", e.message);
    }
  };

  const addLog = async () => {
    const w = parseFloat(logWeight);
    if (!w || isNaN(w)) return Alert.alert("Invalid", "Enter weight in lbs");
    try {
      await api.addTransformation({ weight_lbs: w, body_fat_pct: null, photo_base64: null, notes: null });
      setLogWeight("");
      await reload();
      await refresh();
    } catch (e: any) {
      Alert.alert("Error", e.message);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
          <Text style={styles.title}>FIGHTER PROFILE</Text>
          <Text style={styles.sub}>{user?.email}</Text>

          <Section title="SUBSCRIPTION">
            <View style={styles.tierRow}>
              <View style={styles.tierBadge}>
                <Text style={styles.tierBadgeText}>{(user?.tier || "free").toUpperCase()}</Text>
              </View>
              {user?.tier_expires_at && user.tier !== "free" && (
                <Text style={styles.tierExp}>
                  Renews: {new Date(user.tier_expires_at).toLocaleDateString()}
                </Text>
              )}
            </View>
            <TouchableOpacity testID="manage-subscription-btn" onPress={() => router.push("/paywall")} style={styles.btn}>
              <Text style={styles.btnText}>{user?.tier === "free" ? "UPGRADE PLAN" : "MANAGE / RENEW"}</Text>
            </TouchableOpacity>
          </Section>

          <Section title="PHYSICAL METRICS">
            <Row>
              <Field label="STANCE" value={stance} onChange={setStance} placeholder="Orthodox" testID="p-stance" />
              <Field label="WEIGHT (lbs)" value={weight} onChange={setWeight} placeholder="185" keyboardType="numeric" testID="p-weight" />
            </Row>
            <Row>
              <Field label="HEIGHT (in)" value={height} onChange={setHeight} placeholder="70" keyboardType="numeric" testID="p-height" />
              <Field label="REACH (in)" value={reach} onChange={setReach} placeholder="72" keyboardType="numeric" testID="p-reach" />
            </Row>
            <Field label="TARGET WEIGHT (lbs)" value={target} onChange={setTarget} placeholder="170" keyboardType="numeric" testID="p-target" />
            <TouchableOpacity testID="save-profile-btn" onPress={saveProfile} style={styles.btn}>
              <Text style={styles.btnText}>SAVE PROFILE</Text>
            </TouchableOpacity>
          </Section>

          <Section title="LOG FIGHT RESULT">
            <Field label="OPPONENT" value={opponent} onChange={setOpponent} placeholder="John Doe" testID="fight-opponent" />
            <View style={styles.outcomeRow}>
              {["WIN_KO", "WIN_DEC", "LOSS_KO", "LOSS_DEC", "DRAW"].map((o) => (
                <TouchableOpacity
                  key={o}
                  testID={`outcome-${o}`}
                  onPress={() => setOutcome(o)}
                  style={[styles.outcomeChip, outcome === o && styles.outcomeChipActive]}
                >
                  <Text style={[styles.outcomeText, outcome === o && { color: "#fff" }]}>{o}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity testID="add-fight-btn" onPress={addFight} style={styles.btn}>
              <Text style={styles.btnText}>ADD FIGHT</Text>
            </TouchableOpacity>
            <View style={{ marginTop: 12 }}>
              {fights.map((f) => (
                <View key={f.id} style={styles.histRow}>
                  <Ionicons
                    name={f.outcome.startsWith("WIN") ? "checkmark-circle" : f.outcome === "DRAW" ? "remove-circle" : "close-circle"}
                    size={20}
                    color={f.outcome.startsWith("WIN") ? COLORS.success : f.outcome === "DRAW" ? COLORS.warning : COLORS.primary}
                  />
                  <Text style={{ color: COLORS.text, marginLeft: 8, flex: 1 }}>vs {f.opponent_name}</Text>
                  <Text style={{ color: COLORS.textMuted, fontSize: 11 }}>{f.outcome}</Text>
                </View>
              ))}
            </View>
          </Section>

          <Section title="TRANSFORMATION LOG">
            <View style={{ flexDirection: "row", alignItems: "flex-end" }}>
              <View style={{ flex: 1 }}>
                <Field label="LOG WEIGHT (lbs)" value={logWeight} onChange={setLogWeight} placeholder="261.4" keyboardType="numeric" testID="log-weight-input" />
              </View>
              <TouchableOpacity testID="log-weight-btn" onPress={addLog} style={[styles.btn, { marginLeft: 8, marginTop: 0, paddingHorizontal: 18 }]}>
                <Text style={styles.btnText}>LOG</Text>
              </TouchableOpacity>
            </View>
            <View style={{ marginTop: 8 }}>
              {logs.slice(0, 5).map((l) => (
                <View key={l.id} style={styles.histRow}>
                  <Ionicons name="trending-down" size={16} color={COLORS.success} />
                  <Text style={{ color: COLORS.text, marginLeft: 8, flex: 1 }}>{l.weight_lbs.toFixed(1)} lbs</Text>
                  <Text style={{ color: COLORS.textMuted, fontSize: 11 }}>{l.log_date.slice(0, 10)}</Text>
                </View>
              ))}
            </View>
          </Section>

          <TouchableOpacity testID="profile-logout-btn" onPress={logout} style={[styles.btn, { backgroundColor: COLORS.surface, marginTop: 32, borderWidth: 1, borderColor: COLORS.border }]}>
            <Text style={[styles.btnText, { color: COLORS.text }]}>LOG OUT</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const Row = ({ children }: any) => <View style={{ flexDirection: "row", gap: 8 }}>{children}</View>;

const Field = ({ label, value, onChange, placeholder, keyboardType, testID }: any) => (
  <View style={{ flex: 1, marginBottom: 10 }}>
    <Text style={styles.fieldLabel}>{label}</Text>
    <TextInput
      testID={testID}
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={COLORS.textMuted}
      keyboardType={keyboardType}
      style={styles.input}
    />
  </View>
);

const Section = ({ title, children }: any) => (
  <View style={{ marginTop: 24 }}>
    <Text style={styles.sectionTitle}>{title}</Text>
    {children}
  </View>
);

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  title: { color: COLORS.text, fontSize: 22, fontWeight: "900", letterSpacing: 2 },
  sub: { color: COLORS.textMuted, fontSize: 12, marginTop: 4 },
  sectionTitle: { color: COLORS.primary, fontSize: 12, fontWeight: "900", letterSpacing: 2, marginBottom: 10 },
  fieldLabel: { color: COLORS.textMuted, fontSize: 10, letterSpacing: 1.5, fontWeight: "700", marginBottom: 4 },
  input: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, color: COLORS.text, padding: 12, fontSize: 14 },
  btn: { backgroundColor: COLORS.primary, padding: 14, alignItems: "center", marginTop: 8 },
  btnText: { color: "#fff", fontWeight: "900", letterSpacing: 2, fontSize: 13 },
  outcomeRow: { flexDirection: "row", flexWrap: "wrap", marginBottom: 8 },
  outcomeChip: { backgroundColor: COLORS.surface, borderColor: COLORS.border, borderWidth: 1, padding: 8, marginRight: 6, marginBottom: 6 },
  outcomeChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  outcomeText: { color: COLORS.textMuted, fontSize: 10, letterSpacing: 1, fontWeight: "700" },
  histRow: { flexDirection: "row", alignItems: "center", padding: 10, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, marginBottom: 6 },
  tierRow: { flexDirection: "row", alignItems: "center", marginBottom: 10 },
  tierBadge: { backgroundColor: COLORS.primary, paddingHorizontal: 12, paddingVertical: 4 },
  tierBadgeText: { color: "#fff", fontSize: 12, fontWeight: "900", letterSpacing: 2 },
  tierExp: { color: COLORS.textMuted, fontSize: 11, marginLeft: 12 },
});
