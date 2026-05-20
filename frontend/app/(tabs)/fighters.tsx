import { useEffect, useState } from "react";
import { View, Text, StyleSheet, FlatList, TouchableOpacity, TextInput, Image } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { api, COLORS, Fighter } from "@/src/api";
import { Ionicons } from "@expo/vector-icons";

export default function Fighters() {
  const router = useRouter();
  const [fighters, setFighters] = useState<Fighter[]>([]);
  const [q, setQ] = useState("");

  useEffect(() => {
    api.listFighters().then(setFighters).catch(() => {});
  }, []);

  const filtered = fighters.filter(
    (f) =>
      f.name.toLowerCase().includes(q.toLowerCase()) ||
      f.discipline.toLowerCase().includes(q.toLowerCase()) ||
      (f.nickname || "").toLowerCase().includes(q.toLowerCase()),
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.title}>FIGHTERS DATABASE</Text>
        <Text style={styles.sub}>{fighters.length} legends archived</Text>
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
  header: { padding: 16, paddingBottom: 8 },
  title: { color: COLORS.text, fontSize: 22, fontWeight: "900", letterSpacing: 2 },
  sub: { color: COLORS.textMuted, fontSize: 12, marginTop: 2, letterSpacing: 1 },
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
});
