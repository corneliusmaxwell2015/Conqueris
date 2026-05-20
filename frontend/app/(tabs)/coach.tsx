import { useState, useEffect } from "react";
import { useRouter } from "expo-router";
import {
  View, Text, StyleSheet, TextInput, TouchableOpacity, ScrollView,
  ActivityIndicator, KeyboardAvoidingView, Platform, FlatList, Image,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { api, COLORS, Fighter, SENSEI_AVATAR } from "@/src/api";

export default function CoachTab() {
  const router = useRouter();
  const [fighters, setFighters] = useState<Fighter[]>([]);
  const [selected, setSelected] = useState<Fighter | null>(null);
  const [extra, setExtra] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<{ recommendation: string; style_name?: string } | null>(null);

  useEffect(() => {
    api.listFighters().then(setFighters).catch(() => {});
  }, []);

  const run = async () => {
    if (!selected && !extra.trim()) return;
    setBusy(true);
    setOutput(null);
    try {
      const res = await api.styleCoach(
        extra.trim() || `Opponent profile: ${selected?.name}`,
        selected?.id,
        notes.trim() || undefined,
      );
      setOutput({ recommendation: res.recommendation, style_name: res.style_name });
    } catch (e: any) {
      setOutput({ recommendation: `ERROR: ${e.message}\n\nMake sure Universal Key has balance.` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          <View style={styles.headerRow}>
            <Image source={{ uri: SENSEI_AVATAR }} style={styles.senseiHead} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.title}>AI SENSEI COPILOT</Text>
              <Text style={styles.sub}>Synthesize a custom counter-style for your opponent</Text>
            </View>
            <TouchableOpacity testID="forge-lab-btn" onPress={() => router.push("/forge")} style={styles.labBtn}>
              <Ionicons name="flame" size={14} color="#000" />
              <Text style={styles.labBtnText}>FORGE LAB</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.sectionLabel}>1 · SELECT OPPONENT FROM DB</Text>
          <FlatList
            horizontal
            data={fighters}
            keyExtractor={(f) => f.id}
            showsHorizontalScrollIndicator={false}
            renderItem={({ item }) => {
              const isSel = selected?.id === item.id;
              return (
                <TouchableOpacity
                  testID={`coach-fighter-${item.id}`}
                  onPress={() => setSelected(isSel ? null : item)}
                  style={[styles.opponent, isSel && styles.opponentSel]}
                >
                  {item.image_url ? <Image source={{ uri: item.image_url }} style={styles.oppImg} /> :
                    <View style={[styles.oppImg, { backgroundColor: COLORS.surfaceElevated, alignItems: "center", justifyContent: "center" }]}>
                      <Text style={{ fontSize: 24 }}>🥊</Text>
                    </View>}
                  <Text style={styles.oppName} numberOfLines={1}>{item.name}</Text>
                  <Text style={styles.oppDisc} numberOfLines={1}>{item.discipline}</Text>
                </TouchableOpacity>
              );
            }}
          />

          <Text style={styles.sectionLabel}>2 · ADD CONTEXT (OPTIONAL)</Text>
          <TextInput
            testID="coach-opponent-input"
            placeholder="Describe opponent strengths/habits..."
            placeholderTextColor={COLORS.textMuted}
            value={extra}
            onChangeText={setExtra}
            style={[styles.input, { minHeight: 60 }]}
            multiline
          />

          <Text style={styles.sectionLabel}>3 · YOUR NOTES (OPTIONAL)</Text>
          <TextInput
            testID="coach-notes-input"
            placeholder="Your own constraints — injuries, preferred range..."
            placeholderTextColor={COLORS.textMuted}
            value={notes}
            onChangeText={setNotes}
            style={[styles.input, { minHeight: 60 }]}
            multiline
          />

          <TouchableOpacity
            testID="coach-generate-btn"
            onPress={run}
            disabled={busy || (!selected && !extra.trim())}
            style={[styles.runBtn, (busy || (!selected && !extra.trim())) && { opacity: 0.5 }]}
          >
            {busy ? <ActivityIndicator color="#fff" /> : <>
              <Ionicons name="flash" size={18} color="#fff" />
              <Text style={styles.runBtnText}>FORGE CUSTOM STYLE</Text>
            </>}
          </TouchableOpacity>

          {output && (
            <View style={styles.outputCard} testID="coach-output">
              <View style={styles.outputHeaderRow}>
                <Image source={{ uri: SENSEI_AVATAR }} style={styles.outputAvatar} />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={styles.outputBy}>SENSEI · TACTICAL REPORT</Text>
                  {output.style_name && <Text style={styles.outputStyle}>★ {output.style_name}</Text>}
                </View>
              </View>
              <Text style={styles.outputText}>{output.recommendation}</Text>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  title: { color: COLORS.text, fontSize: 22, fontWeight: "900", letterSpacing: 2 },
  sub: { color: COLORS.textMuted, fontSize: 12, marginTop: 4, letterSpacing: 1, marginBottom: 16 },
  sectionLabel: { color: COLORS.primary, fontSize: 11, fontWeight: "900", letterSpacing: 2, marginTop: 18, marginBottom: 8 },
  opponent: { width: 100, marginRight: 8, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  opponentSel: { borderColor: COLORS.primary, borderWidth: 2 },
  oppImg: { width: "100%", height: 80 },
  oppName: { color: COLORS.text, fontSize: 11, fontWeight: "700", padding: 6 },
  oppDisc: { color: COLORS.textMuted, fontSize: 9, paddingHorizontal: 6, paddingBottom: 6 },
  input: {
    backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border,
    color: COLORS.text, padding: 12, fontSize: 13, textAlignVertical: "top",
  },
  runBtn: {
    backgroundColor: COLORS.primary, padding: 16, marginTop: 20, alignItems: "center",
    flexDirection: "row", justifyContent: "center", gap: 8,
  },
  runBtnText: { color: "#fff", fontWeight: "900", letterSpacing: 2, fontSize: 14 },
  outputCard: {
    backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.primary,
    padding: 16, marginTop: 20,
  },
  outputStyle: { color: COLORS.primary, fontSize: 18, fontWeight: "900", letterSpacing: 1.5, marginTop: 2 },
  outputText: { color: COLORS.text, fontSize: 13, lineHeight: 20, fontFamily: Platform.select({ ios: "Menlo", android: "monospace" }) },
  headerRow: { flexDirection: "row", alignItems: "center", marginBottom: 16 },
  senseiHead: { width: 56, height: 76, borderWidth: 2, borderColor: COLORS.primary },
  outputHeaderRow: { flexDirection: "row", alignItems: "center", marginBottom: 12 },
  outputAvatar: { width: 36, height: 50, borderWidth: 1, borderColor: COLORS.primary },
  outputBy: { color: COLORS.primary, fontSize: 10, fontWeight: "900", letterSpacing: 2 },
  labBtn: { flexDirection: "row", alignItems: "center", backgroundColor: COLORS.gold, paddingHorizontal: 10, paddingVertical: 6, gap: 4 },
  labBtnText: { color: "#000", fontSize: 10, fontWeight: "900", letterSpacing: 1.5 },
});
