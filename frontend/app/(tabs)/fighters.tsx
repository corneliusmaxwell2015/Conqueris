import { useEffect, useState } from "react";
import { View, Text, StyleSheet, FlatList, TouchableOpacity, TextInput, Image, Modal, ActivityIndicator, Alert, ScrollView, KeyboardAvoidingView, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { api, COLORS, Fighter } from "@/src/api";
import { Ionicons } from "@expo/vector-icons";

export default function Fighters() {
  const router = useRouter();
  const [fighters, setFighters] = useState<Fighter[]>([]);
  const [q, setQ] = useState("");

  // Add fighter modal state
  const [addOpen, setAddOpen] = useState(false);
  const [searchName, setSearchName] = useState("");
  const [enriching, setEnriching] = useState(false);
  const [enriched, setEnriched] = useState<{ proposed: Fighter; wiki_title?: string | null; wiki_url?: string | null; raw_extract?: string | null } | null>(null);
  const [saving, setSaving] = useState(false);

  const load = () => api.listFighters().then(setFighters).catch(() => {});

  useEffect(() => { load(); }, []);

  const runEnrich = async () => {
    if (!searchName.trim()) return;
    setEnriching(true);
    setEnriched(null);
    try {
      const r = await api.enrichFighter(searchName.trim());
      setEnriched(r);
    } catch (e: any) {
      Alert.alert("Lookup failed", e.message || "Could not find on Wikipedia");
    } finally {
      setEnriching(false);
    }
  };

  const saveProposed = async () => {
    if (!enriched) return;
    setSaving(true);
    try {
      await api.saveFighter(enriched.proposed);
      setAddOpen(false);
      setEnriched(null);
      setSearchName("");
      await load();
      Alert.alert("Added", `${enriched.proposed.name} is now in your DB.`);
    } catch (e: any) {
      Alert.alert("Save failed", e.message);
    } finally {
      setSaving(false);
    }
  };

  const filtered = fighters.filter(
    (f) =>
      f.name.toLowerCase().includes(q.toLowerCase()) ||
      f.discipline.toLowerCase().includes(q.toLowerCase()) ||
      (f.nickname || "").toLowerCase().includes(q.toLowerCase()),
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>FIGHTERS DATABASE</Text>
          <Text style={styles.sub}>{fighters.length} legends archived</Text>
        </View>
        <TouchableOpacity testID="add-fighter-btn" onPress={() => setAddOpen(true)} style={styles.addBtn}>
          <Ionicons name="add" size={18} color="#000" />
          <Text style={styles.addBtnText}>ADD</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.searchBox}>
        <Ionicons name="search" size={18} color={COLORS.textMuted} />
        <TextInput
          testID="fighter-search-input"
          placeholder="Search by name, style, discipline..."
          placeholderTextColor={COLORS.textMuted}
          value={q}
          onChangeText={setQ}
          style={styles.search}
        />
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(f) => f.id}
        renderItem={({ item }) => (
          <TouchableOpacity
            testID={`fighter-card-${item.id}`}
            onPress={() => router.push(`/fighter/${item.id}`)}
            style={styles.card}
          >
            {item.image_url ? (
              <Image source={{ uri: item.image_url }} style={styles.cardImg} />
            ) : (
              <View style={[styles.cardImg, { backgroundColor: COLORS.surfaceElevated, alignItems: "center", justifyContent: "center" }]}>
                <Text style={{ fontSize: 28 }}>🥊</Text>
              </View>
            )}
            <View style={styles.cardBody}>
              <Text style={styles.cardName} numberOfLines={1}>{item.name}</Text>
              {item.nickname && <Text style={styles.cardNick} numberOfLines={1}>"{item.nickname}"</Text>}
              <View style={styles.tagsRow}>
                <Tag label={item.discipline} />
                <Tag label={item.stance} />
              </View>
              <View style={styles.statsRow}>
                <MiniStat label="SPD" value={item.speed} />
                <MiniStat label="PWR" value={item.power} />
                <MiniStat label="IQ" value={item.fight_iq} />
              </View>
            </View>
          </TouchableOpacity>
        )}
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
      />
    </SafeAreaView>
  );
}

const Tag = ({ label }: { label: string }) => (
  <View style={styles.tag}>
    <Text style={styles.tagText}>{label.toUpperCase()}</Text>
  </View>
);

const MiniStat = ({ label, value }: { label: string; value: number }) => (
  <View style={styles.miniStat}>
    <Text style={styles.miniStatLabel}>{label}</Text>
    <Text style={styles.miniStatVal}>{value}</Text>
  </View>
);

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  header: { padding: 16, paddingBottom: 8, flexDirection: "row", alignItems: "center" },
  title: { color: COLORS.text, fontSize: 22, fontWeight: "900", letterSpacing: 2 },
  sub: { color: COLORS.textMuted, fontSize: 12, marginTop: 2, letterSpacing: 1 },
  addBtn: { flexDirection: "row", alignItems: "center", backgroundColor: COLORS.gold, paddingHorizontal: 12, paddingVertical: 8, gap: 4 },
  addBtnText: { color: "#000", fontSize: 12, fontWeight: "900", letterSpacing: 1.5 },
  searchBox: {
    margin: 16,
    marginTop: 8,
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
  },
  search: { color: COLORS.text, marginLeft: 8, flex: 1, fontSize: 14 },
  card: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: "row",
  },
  cardImg: { width: 100, height: 130 },
  cardBody: { flex: 1, padding: 12 },
  cardName: { color: COLORS.text, fontSize: 16, fontWeight: "900", letterSpacing: 1 },
  cardNick: { color: COLORS.primary, fontSize: 12, marginTop: 2, fontStyle: "italic" },
  tagsRow: { flexDirection: "row", marginTop: 8, flexWrap: "wrap" },
  tag: { backgroundColor: COLORS.surfaceElevated, paddingHorizontal: 8, paddingVertical: 3, marginRight: 6, marginBottom: 4, borderWidth: 1, borderColor: COLORS.border },
  tagText: { color: COLORS.textMuted, fontSize: 9, letterSpacing: 1.5, fontWeight: "700" },
  statsRow: { flexDirection: "row", marginTop: 10 },
  miniStat: { marginRight: 16 },
  miniStatLabel: { color: COLORS.textMuted, fontSize: 9, letterSpacing: 1, fontWeight: "700" },
  miniStatVal: { color: COLORS.text, fontSize: 16, fontWeight: "900" },
  modalWrap: { flex: 1, backgroundColor: "rgba(0,0,0,0.85)", padding: 16, justifyContent: "center" },
  modalCard: { backgroundColor: COLORS.surface, padding: 16, borderWidth: 1, borderColor: COLORS.border, maxHeight: "92%" },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 },
  modalTitle: { color: COLORS.text, fontSize: 14, fontWeight: "900", letterSpacing: 2 },
  modalHint: { color: COLORS.textMuted, fontSize: 11, marginBottom: 10, lineHeight: 15 },
  input: { backgroundColor: COLORS.surfaceElevated, color: COLORS.text, padding: 12, fontSize: 14, borderWidth: 1, borderColor: COLORS.border },
  enrichBtn: { backgroundColor: COLORS.gold, paddingHorizontal: 14, justifyContent: "center", alignItems: "center" },
  enrichBtnText: { color: "#000", fontWeight: "900", letterSpacing: 1.5, fontSize: 12 },
  previewScroll: { marginTop: 12, backgroundColor: COLORS.surfaceElevated, borderWidth: 1, borderColor: COLORS.border, maxHeight: 460 },
  previewImg: { width: 80, height: 100 },
  previewName: { color: COLORS.text, fontSize: 16, fontWeight: "900", letterSpacing: 1 },
  previewDisc: { color: COLORS.primary, fontSize: 11, marginTop: 2, fontWeight: "700" },
  previewRec: { color: COLORS.gold, fontSize: 14, marginTop: 4, fontWeight: "900" },
  previewBio: { color: COLORS.textMuted, fontSize: 11, marginTop: 4 },
  statsBlock: { marginTop: 12 },
  statRow: { flexDirection: "row", alignItems: "center", marginBottom: 5 },
  statLabel: { color: COLORS.textMuted, fontSize: 10, fontWeight: "700", width: 90 },
  statBar: { flex: 1, height: 6, backgroundColor: COLORS.surface },
  statFill: { height: 6, backgroundColor: COLORS.primary },
  statVal: { color: COLORS.text, fontSize: 11, fontWeight: "900", width: 30, textAlign: "right" },
  bioText: { color: COLORS.text, fontSize: 12, lineHeight: 17, marginTop: 12 },
  wikiLink: { color: COLORS.secondary, fontSize: 10, marginTop: 8, fontStyle: "italic" },
  saveBtn: { backgroundColor: COLORS.primary, padding: 14, alignItems: "center", marginTop: 12 },
  saveBtnText: { color: "#fff", fontWeight: "900", letterSpacing: 2, fontSize: 13 },
});
