import { useState, useEffect } from "react";
import {
  View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, ActivityIndicator,
  Alert, KeyboardAvoidingView, Platform, FlatList, Image,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { api, COLORS, Fighter, FightCamp, SENSEI_AVATAR } from "@/src/api";
import { useAuth } from "@/src/auth";

const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
const DAY_LABELS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];

async function uriToBase64(uri: string): Promise<string> {
  const res = await fetch(uri);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(((reader.result as string) || "").split(",")[1] || "");
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export default function ForgeScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const isElite = user?.tier === "elite";

  const [fighters, setFighters] = useState<Fighter[]>([]);
  const [selectedFighter, setSelectedFighter] = useState<Fighter | null>(null);
  const [oppDesc, setOppDesc] = useState("");
  const [fightDate, setFightDate] = useState("");
  const [camp, setCamp] = useState<FightCamp | null>(null);
  const [campBusy, setCampBusy] = useState(false);
  const [bodyBusy, setBodyBusy] = useState(false);
  const [bodyResult, setBodyResult] = useState<{ analysis: string; estimated_body_fat?: string } | null>(null);

  useEffect(() => {
    api.listFighters().then(setFighters).catch(() => {});
    api.getCamp().then((c) => { if (c) setCamp(c); }).catch(() => {});
  }, []);

  const generate = async () => {
    if (!isElite) {
      Alert.alert("ELITE only", "Upgrade to ELITE to generate AI fight camps.", [
        { text: "Cancel", style: "cancel" },
        { text: "Upgrade", onPress: () => router.push("/paywall") },
      ]);
      return;
    }
    if (!oppDesc.trim() && !selectedFighter) {
      Alert.alert("Missing", "Describe the opponent or pick from DB");
      return;
    }
    setCampBusy(true);
    try {
      const c = await api.generateCamp(
        oppDesc.trim() || `Opponent: ${selectedFighter?.name}`,
        selectedFighter?.id,
        6,
        fightDate.trim() || undefined,
      );
      setCamp(c);
    } catch (e: any) {
      Alert.alert("Generate failed", e.message);
    } finally {
      setCampBusy(false);
    }
  };

  const runBodyComp = async () => {
    if (!isElite) {
      Alert.alert("ELITE only", "Upgrade to ELITE for AI body composition analysis.", [
        { text: "Cancel", style: "cancel" },
        { text: "Upgrade", onPress: () => router.push("/paywall") },
      ]);
      return;
    }
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permission needed", "Please allow gallery access.");
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.6 });
    if (res.canceled || !res.assets?.[0]) return;
    setBodyBusy(true);
    setBodyResult(null);
    try {
      const b64 = await uriToBase64(res.assets[0].uri);
      const r = await api.bodyComposition(b64);
      setBodyResult(r);
    } catch (e: any) {
      Alert.alert("Analysis failed", e.message);
    } finally {
      setBodyBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          <View style={styles.headerRow}>
            <Image source={{ uri: SENSEI_AVATAR }} style={styles.senseiHead} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.title}>FORGE — ELITE LAB</Text>
              <Text style={styles.sub}>6-week AI fight camps + body composition analysis</Text>
              {!isElite && (
                <TouchableOpacity testID="forge-upgrade-btn" onPress={() => router.push("/paywall")} style={styles.upgradePill}>
                  <Ionicons name="lock-closed" size={11} color="#000" />
                  <Text style={styles.upgradePillText}>UNLOCK WITH ELITE</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* 6-WEEK CAMP */}
          <Text style={styles.sectionLabel}>★ 6-WEEK FIGHT CAMP</Text>

          <FlatList
            horizontal
            data={fighters}
            keyExtractor={(f) => f.id}
            showsHorizontalScrollIndicator={false}
            renderItem={({ item }) => {
              const isSel = selectedFighter?.id === item.id;
              return (
                <TouchableOpacity
                  testID={`forge-fighter-${item.id}`}
                  onPress={() => setSelectedFighter(isSel ? null : item)}
                  style={[styles.fighterChip, isSel && styles.fighterChipSel]}
                >
                  <Text style={styles.fighterChipName} numberOfLines={1}>{item.name}</Text>
                </TouchableOpacity>
              );
            }}
            style={{ marginBottom: 10 }}
          />

          <TextInput
            testID="forge-opp-input"
            placeholder="Opponent description (style, tendencies)..."
            placeholderTextColor={COLORS.textMuted}
            value={oppDesc}
            onChangeText={setOppDesc}
            style={[styles.input, { minHeight: 60 }]}
            multiline
          />
          <TextInput
            testID="forge-date-input"
            placeholder="Fight date (YYYY-MM-DD, optional)"
            placeholderTextColor={COLORS.textMuted}
            value={fightDate}
            onChangeText={setFightDate}
            style={styles.input}
          />

          <TouchableOpacity
            testID="forge-generate-btn"
            onPress={generate}
            disabled={campBusy}
            style={[styles.runBtn, { backgroundColor: isElite ? COLORS.gold : COLORS.surfaceElevated, opacity: campBusy ? 0.6 : 1 }]}
          >
            {campBusy ? <ActivityIndicator color="#000" /> : <>
              <Ionicons name="flame" size={18} color={isElite ? "#000" : COLORS.textMuted} />
              <Text style={[styles.runBtnText, { color: isElite ? "#000" : COLORS.textMuted }]}>FORGE 6-WEEK CAMP</Text>
            </>}
          </TouchableOpacity>

          {camp && camp.plan.length > 0 && (
            <View style={{ marginTop: 16 }} testID="camp-output">
              {camp.plan.map((w) => (
                <View key={w.week} style={styles.weekCard}>
                  <View style={styles.weekHeader}>
                    <Text style={styles.weekNum}>WEEK {w.week}</Text>
                    <Text style={styles.weekFocus} numberOfLines={1}>{w.focus}</Text>
                  </View>
                  {DAYS.map((d, idx) => (
                    <View key={d} style={styles.dayRow}>
                      <Text style={styles.dayLabel}>{DAY_LABELS[idx]}</Text>
                      <Text style={styles.dayText}>{(w as any)[d]}</Text>
                    </View>
                  ))}
                </View>
              ))}
            </View>
          )}

          {/* BODY COMP */}
          <Text style={[styles.sectionLabel, { marginTop: 28 }]}>★ AI BODY COMPOSITION</Text>
          <Text style={styles.bodyHint}>Upload a progress photo — Sensei estimates body fat, muscle development, and gives camp focus suggestions.</Text>
          <TouchableOpacity
            testID="bodycomp-btn"
            onPress={runBodyComp}
            disabled={bodyBusy}
            style={[styles.runBtn, { backgroundColor: isElite ? COLORS.secondary : COLORS.surfaceElevated, opacity: bodyBusy ? 0.6 : 1 }]}
          >
            {bodyBusy ? <ActivityIndicator color="#fff" /> : <>
              <Ionicons name="body" size={18} color={isElite ? "#fff" : COLORS.textMuted} />
              <Text style={[styles.runBtnText, { color: isElite ? "#fff" : COLORS.textMuted }]}>ANALYZE PROGRESS PHOTO</Text>
            </>}
          </TouchableOpacity>

          {bodyResult && (
            <View style={styles.bodyCard} testID="body-output">
              {bodyResult.estimated_body_fat && (
                <Text style={styles.bodyFat}>BODY FAT: {bodyResult.estimated_body_fat}</Text>
              )}
              <Text style={styles.bodyText}>{bodyResult.analysis}</Text>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  headerRow: { flexDirection: "row", alignItems: "center", marginBottom: 16 },
  senseiHead: { width: 56, height: 76, borderWidth: 2, borderColor: COLORS.gold },
  title: { color: COLORS.text, fontSize: 20, fontWeight: "900", letterSpacing: 2 },
  sub: { color: COLORS.textMuted, fontSize: 11, marginTop: 4, letterSpacing: 1 },
  upgradePill: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: COLORS.gold, paddingHorizontal: 8, paddingVertical: 4, marginTop: 8 },
  upgradePillText: { color: "#000", fontSize: 10, fontWeight: "900", letterSpacing: 1.5 },
  sectionLabel: { color: COLORS.gold, fontSize: 12, fontWeight: "900", letterSpacing: 2, marginTop: 10, marginBottom: 10 },
  fighterChip: { paddingHorizontal: 12, paddingVertical: 8, marginRight: 6, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  fighterChipSel: { borderColor: COLORS.gold, borderWidth: 2 },
  fighterChipName: { color: COLORS.text, fontSize: 12, fontWeight: "700", maxWidth: 110 },
  input: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, color: COLORS.text, padding: 12, fontSize: 13, marginBottom: 8, textAlignVertical: "top" },
  runBtn: { padding: 14, marginTop: 6, alignItems: "center", flexDirection: "row", justifyContent: "center", gap: 8 },
  runBtnText: { fontWeight: "900", letterSpacing: 2, fontSize: 13 },
  weekCard: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, marginBottom: 10, padding: 12 },
  weekHeader: { flexDirection: "row", alignItems: "baseline", marginBottom: 8 },
  weekNum: { color: COLORS.gold, fontSize: 14, fontWeight: "900", letterSpacing: 2 },
  weekFocus: { color: COLORS.text, fontSize: 12, marginLeft: 10, fontWeight: "700", flex: 1 },
  dayRow: { flexDirection: "row", paddingVertical: 4, borderTopWidth: 1, borderTopColor: COLORS.border },
  dayLabel: { color: COLORS.primary, fontSize: 10, fontWeight: "900", letterSpacing: 1, width: 40, paddingTop: 2 },
  dayText: { color: COLORS.text, fontSize: 12, lineHeight: 16, flex: 1 },
  bodyHint: { color: COLORS.textMuted, fontSize: 11, marginBottom: 10, lineHeight: 16 },
  bodyCard: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.secondary, padding: 14, marginTop: 12 },
  bodyFat: { color: COLORS.secondary, fontSize: 16, fontWeight: "900", letterSpacing: 1.5, marginBottom: 8 },
  bodyText: { color: COLORS.text, fontSize: 13, lineHeight: 19 },
});
