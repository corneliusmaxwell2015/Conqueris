import { useEffect, useState, useCallback } from "react";
import { View, Text, StyleSheet, ScrollView, RefreshControl, ImageBackground, TouchableOpacity } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api, COLORS, Video, FightResult, TransformationLog } from "@/src/api";
import { useAuth } from "@/src/auth";

export default function Dashboard() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [videos, setVideos] = useState<Video[]>([]);
  const [results, setResults] = useState<FightResult[]>([]);
  const [logs, setLogs] = useState<TransformationLog[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [v, r, t] = await Promise.all([api.listVideos(), api.listFightResults(), api.listTransformation()]);
      setVideos(v);
      setResults(r);
      setLogs(t);
    } catch {}
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const lastLog = logs[0];
  const firstLog = logs[logs.length - 1];
  const totalLoss = firstLog && lastLog ? (firstLog.weight_lbs - lastLog.weight_lbs).toFixed(1) : "0.0";
  const wins = results.filter((r) => r.outcome.startsWith("WIN")).length;
  const losses = results.filter((r) => r.outcome.startsWith("LOSS")).length;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.primary} />}
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.hello}>WELCOME BACK</Text>
            <Text style={styles.name} testID="dashboard-username">{user?.display_name || "FIGHTER"}</Text>
          </View>
          <TouchableOpacity onPress={logout} testID="logout-btn" style={styles.iconBtn}>
            <Ionicons name="log-out-outline" size={22} color={COLORS.textMuted} />
          </TouchableOpacity>
        </View>

        <ImageBackground
          source={{ uri: "https://images.pexels.com/photos/30491962/pexels-photo-30491962.jpeg" }}
          style={styles.hero}
          imageStyle={{ opacity: 0.35 }}
        >
          <View style={styles.heroOverlay}>
            <Text style={styles.heroLabel}>MISSION CONTROL</Text>
            <Text style={styles.heroTitle}>{user?.current_weight_lbs ?? "—"} <Text style={styles.unit}>LBS</Text></Text>
            <Text style={styles.heroSub}>
              Target: {user?.target_weight_lbs ?? "—"} lbs · Cut: {totalLoss} lbs
            </Text>
          </View>
        </ImageBackground>

        <View style={styles.grid}>
          <Stat label="VIDEOS" value={String(videos.length)} icon="videocam" />
          <Stat label="WINS" value={String(wins)} icon="trophy" />
          <Stat label="LOSSES" value={String(losses)} icon="close-circle" />
          <Stat label="LOGS" value={String(logs.length)} icon="trending-up" />
        </View>

        <Section title="RECENT FIGHT TAPE">
          {videos.length === 0 ? (
            <Empty text="No tape recorded yet. Hit RECORD to capture a fight." />
          ) : (
            videos.slice(0, 3).map((v) => (
              <TouchableOpacity
                key={v.id}
                testID={`dashboard-video-${v.id}`}
                onPress={() => router.push(`/video/${v.id}`)}
                style={styles.row}
              >
                <Ionicons name="play-circle" size={28} color={COLORS.primary} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={styles.rowTitle} numberOfLines={1}>{v.title}</Text>
                  <Text style={styles.rowSub}>
                    {v.markers.length} markers · {v.source.toUpperCase()}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
              </TouchableOpacity>
            ))
          )}
        </Section>

        <Section title="FIGHT HISTORY">
          {results.length === 0 ? (
            <Empty text="No bouts logged. Add results from your Profile." />
          ) : (
            results.slice(0, 3).map((r) => (
              <View key={r.id} style={styles.row}>
                <Ionicons
                  name={r.outcome.startsWith("WIN") ? "checkmark-circle" : "close-circle"}
                  size={24}
                  color={r.outcome.startsWith("WIN") ? COLORS.success : COLORS.primary}
                />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={styles.rowTitle}>vs {r.opponent_name}</Text>
                  <Text style={styles.rowSub}>{r.outcome} · {r.bout_date}</Text>
                </View>
              </View>
            ))
          )}
        </Section>

        <View style={{ height: 24 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const Stat = ({ label, value, icon }: { label: string; value: string; icon: any }) => (
  <View style={styles.stat}>
    <Ionicons name={icon} size={20} color={COLORS.primary} />
    <Text style={styles.statValue}>{value}</Text>
    <Text style={styles.statLabel}>{label}</Text>
  </View>
);

const Section = ({ title, children }: { title: string; children: any }) => (
  <View style={styles.section}>
    <Text style={styles.sectionTitle}>{title}</Text>
    {children}
  </View>
);

const Empty = ({ text }: { text: string }) => (
  <View style={styles.empty}>
    <Text style={styles.emptyText}>{text}</Text>
  </View>
);

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: 16, paddingBottom: 32 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  hello: { color: COLORS.textMuted, fontSize: 11, letterSpacing: 2, fontWeight: "700" },
  name: { color: COLORS.text, fontSize: 24, fontWeight: "900", letterSpacing: 1 },
  iconBtn: { padding: 8 },
  hero: { height: 140, marginBottom: 16, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  heroOverlay: { flex: 1, padding: 16, justifyContent: "flex-end", backgroundColor: "rgba(10,10,10,0.55)" },
  heroLabel: { color: COLORS.primary, fontSize: 11, letterSpacing: 3, fontWeight: "700" },
  heroTitle: { color: COLORS.text, fontSize: 38, fontWeight: "900", marginTop: 2 },
  unit: { fontSize: 14, color: COLORS.textMuted, fontWeight: "700" },
  heroSub: { color: COLORS.textMuted, fontSize: 12, marginTop: 2 },
  grid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4, marginBottom: 8 },
  stat: {
    flexBasis: "50%",
    padding: 4,
  },
  statValue: { color: COLORS.text, fontSize: 22, fontWeight: "900", marginTop: 6 },
  statLabel: { color: COLORS.textMuted, fontSize: 10, letterSpacing: 2, fontWeight: "700", marginTop: 2 },
  section: { marginTop: 16 },
  sectionTitle: { color: COLORS.text, fontSize: 13, fontWeight: "900", letterSpacing: 2, marginBottom: 10 },
  row: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },
  rowTitle: { color: COLORS.text, fontSize: 14, fontWeight: "700" },
  rowSub: { color: COLORS.textMuted, fontSize: 12, marginTop: 2 },
  empty: { padding: 16, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  emptyText: { color: COLORS.textMuted, fontSize: 13 },
});

// Stat style update needs flexBasis fix — use width via grid system instead
