import { useEffect, useState, useRef } from "react";
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, ActivityIndicator,
  Image, Linking, Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useVideoPlayer, VideoView } from "expo-video";
import { api, COLORS, Video } from "@/src/api";
import { YouTubeEmbed, YouTubeEmbedHandle, extractYouTubeId } from "@/src/YouTubeEmbed";

const EVENT_TYPES: { type: string; color: string; icon: any }[] = [
  { type: "jab", color: "#FF3B30", icon: "flash" },
  { type: "cross", color: "#FF6B35", icon: "flash" },
  { type: "hook", color: "#FFCC00", icon: "swap-horizontal" },
  { type: "uppercut", color: "#32D74B", icon: "arrow-up" },
  { type: "kick", color: "#007AFF", icon: "footsteps" },
  { type: "takedown", color: "#5856D6", icon: "git-branch" },
  { type: "submission", color: "#AF52DE", icon: "lock-closed" },
  { type: "round_start", color: "#A1A1AA", icon: "play" },
  { type: "note", color: "#A1A1AA", icon: "bookmark" },
];

export default function VideoDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [video, setVideo] = useState<Video | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [analyzing, setAnalyzing] = useState(false);

  // Stopwatch
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const intervalRef = useRef<any>(null);

  const load = async () => {
    if (!id) return;
    try {
      const v = await api.getVideo(id);
      setVideo(v);
    } catch (e: any) {
      Alert.alert("Error", e.message);
    }
  };
  useEffect(() => { load(); }, [id]);

  const videoUri = video?.video_base64 || null;
  const player = useVideoPlayer(videoUri, (p) => { p.loop = false; });

  // YouTube embed integration
  const ytId = video?.platform === "youtube" && video.external_url ? extractYouTubeId(video.external_url) : null;
  const ytRef = useRef<YouTubeEmbedHandle>(null);
  const [ytDuration, setYtDuration] = useState<number>(0);

  useEffect(() => {
    const sub = player?.addListener?.("timeUpdate", (e: any) => {
      setCurrentTime(e.currentTime ?? 0);
    });
    return () => { try { sub?.remove?.(); } catch {} };
  }, [player]);

  useEffect(() => {
    if (running) {
      intervalRef.current = setInterval(() => setElapsed((e) => e + 0.1), 100);
    } else {
      clearInterval(intervalRef.current);
    }
    return () => clearInterval(intervalRef.current);
  }, [running]);

  const addMarker = async (type: string) => {
    if (!video) return;
    const ts = videoUri || ytId ? currentTime : elapsed;
    try {
      const updated = await api.addMarker(video.id, { timestamp_sec: ts, event_type: type });
      setVideo(updated);
    } catch (e: any) {
      Alert.alert("Error", e.message);
    }
  };

  const seekTo = (sec: number) => {
    if (ytId && ytRef.current) {
      ytRef.current.seekTo(sec);
      setCurrentTime(sec);
    } else if (videoUri && player) {
      try { (player as any).currentTime = sec; } catch {}
      setCurrentTime(sec);
    } else {
      setElapsed(sec);
    }
  };

  const removeMarker = async (markerId: string) => {
    if (!video) return;
    try {
      const updated = await api.deleteMarker(video.id, markerId);
      setVideo(updated);
    } catch (e: any) {
      Alert.alert("Error", e.message);
    }
  };

  const runAI = async () => {
    if (!video) return;
    setAnalyzing(true);
    try {
      const res = await api.analyzeVideo(video.id);
      setVideo({ ...video, ai_analysis: res.analysis });
    } catch (e: any) {
      Alert.alert("AI error", e.message);
    } finally {
      setAnalyzing(false);
    }
  };

  if (!video) {
    return (
      <SafeAreaView style={styles.safe}>
        <ActivityIndicator color={COLORS.primary} style={{ marginTop: 32 }} />
      </SafeAreaView>
    );
  }

  const sortedMarkers = [...video.markers].sort((a, b) => a.timestamp_sec - b.timestamp_sec);
  const duration = video.duration_sec || Math.max(elapsed, ...sortedMarkers.map((m) => m.timestamp_sec), 60);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <View style={styles.topbar}>
          <TouchableOpacity onPress={() => router.back()} testID="video-back-btn">
            <Ionicons name="chevron-back" size={26} color={COLORS.text} />
          </TouchableOpacity>
          <Text style={styles.title} numberOfLines={1}>{video.title}</Text>
          <View style={{ width: 26 }} />
        </View>

        {videoUri ? (
          <VideoView player={player} style={styles.player} contentFit="contain" allowsFullscreen nativeControls />
        ) : ytId ? (
          <View>
            <YouTubeEmbed
              testID="youtube-embed"
              videoId={ytId}
              onReady={(d) => setYtDuration(d)}
              onTimeUpdate={(t, d) => { setCurrentTime(t); if (d) setYtDuration(d); }}
            />
            <View style={styles.ytBar}>
              <View style={styles.platformPill}>
                <Text style={styles.platformPillText}>YOUTUBE · IN-APP</Text>
              </View>
              <Text style={styles.ytTime}>{currentTime.toFixed(1)}s / {ytDuration ? ytDuration.toFixed(0) + "s" : "—"}</Text>
              <TouchableOpacity testID="yt-open-external" onPress={() => video.external_url && Linking.openURL(video.external_url)} style={styles.ytExtBtn}>
                <Ionicons name="open-outline" size={14} color={COLORS.gold} />
              </TouchableOpacity>
            </View>
            {video.ai_fight_metadata && (video.ai_fight_metadata.fighter_a || video.ai_fight_metadata.fighter_b) && (
              <Text style={styles.aiFightMetaInline}>
                ⚔ {video.ai_fight_metadata.fighter_a || "?"} vs {video.ai_fight_metadata.fighter_b || "?"}
                {video.ai_fight_metadata.event ? ` · ${video.ai_fight_metadata.event}` : ""}
              </Text>
            )}
          </View>
        ) : video.external_url ? (
          <View style={styles.externalCard}>
            {video.external_thumbnail_url && (
              <Image source={{ uri: video.external_thumbnail_url }} style={styles.externalThumb} />
            )}
            <View style={styles.platformPill}>
              <Text style={styles.platformPillText}>{(video.platform || "URL").toUpperCase()}</Text>
            </View>
            <Text style={styles.externalTitle} numberOfLines={2}>{video.title}</Text>
            {video.ai_fight_metadata && (video.ai_fight_metadata.fighter_a || video.ai_fight_metadata.fighter_b) && (
              <Text style={styles.aiFightMeta}>
                ⚔ {video.ai_fight_metadata.fighter_a || "?"} vs {video.ai_fight_metadata.fighter_b || "?"}
                {video.ai_fight_metadata.event ? ` · ${video.ai_fight_metadata.event}` : ""}
              </Text>
            )}
            <TouchableOpacity
              testID="open-platform-btn"
              style={styles.openPlatformBtn}
              onPress={() => video.external_url && Linking.openURL(video.external_url)}
            >
              <Ionicons name="open-outline" size={18} color="#000" />
              <Text style={styles.openPlatformText}>OPEN IN {(video.platform || "PLATFORM").toUpperCase()}</Text>
            </TouchableOpacity>
            <Text style={styles.externalHint}>
              Watch the fight in the official app, then tap event markers below — they sync via stopwatch.
            </Text>
          </View>
        ) : (
          <View style={[styles.player, styles.playerEmpty]}>
            <Ionicons name="film-outline" size={48} color={COLORS.textMuted} />
            <Text style={{ color: COLORS.textMuted, marginTop: 8 }}>No video attached — use stopwatch below</Text>
          </View>
        )}

        {/* Stopwatch */}
        <View style={styles.stopwatch}>
          <Text style={styles.timeBig}>{(videoUri ? currentTime : elapsed).toFixed(1)}s</Text>
          {!videoUri && (
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TouchableOpacity
                testID="stopwatch-toggle"
                onPress={() => setRunning(!running)}
                style={[styles.swBtn, { backgroundColor: running ? COLORS.primary : COLORS.success }]}
              >
                <Ionicons name={running ? "pause" : "play"} size={18} color="#fff" />
                <Text style={styles.swBtnText}>{running ? "PAUSE" : "START"}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="stopwatch-reset"
                onPress={() => { setRunning(false); setElapsed(0); }}
                style={[styles.swBtn, { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border }]}
              >
                <Ionicons name="refresh" size={18} color={COLORS.text} />
                <Text style={styles.swBtnText}>RESET</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Timeline */}
        <View style={styles.timelineWrap}>
          <Text style={styles.sectionLabel}>TIMELINE</Text>
          <View style={styles.timelineTrack}>
            {sortedMarkers.map((m) => {
              const left = `${Math.min(99, (m.timestamp_sec / duration) * 100)}%`;
              const color = EVENT_TYPES.find((e) => e.type === m.event_type)?.color || COLORS.primary;
              return <View key={m.id} style={[styles.timelineDot, { left: left as any, backgroundColor: color }]} />;
            })}
          </View>
          <Text style={styles.timelineMeta}>{sortedMarkers.length} markers · 0s — {Math.round(duration)}s</Text>
        </View>

        {/* Add markers */}
        <Text style={styles.sectionLabel}>MARK EVENT @ CURRENT TIME</Text>
        <View style={styles.eventsGrid}>
          {EVENT_TYPES.map((e) => (
            <TouchableOpacity
              key={e.type}
              testID={`marker-${e.type}`}
              onPress={() => addMarker(e.type)}
              style={[styles.eventChip, { borderColor: e.color }]}
            >
              <Ionicons name={e.icon} size={14} color={e.color} />
              <Text style={[styles.eventChipText, { color: e.color }]}>{e.type.toUpperCase()}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Marker list */}
        <Text style={styles.sectionLabel}>LOGGED EVENTS</Text>
        {sortedMarkers.length === 0 ? (
          <Text style={{ color: COLORS.textMuted, paddingHorizontal: 16, fontSize: 13 }}>No events yet. Tap an event chip to log a moment.</Text>
        ) : sortedMarkers.map((m) => {
          const ev = EVENT_TYPES.find((e) => e.type === m.event_type);
          return (
            <TouchableOpacity key={m.id} testID={`marker-row-${m.id}`} onPress={() => seekTo(m.timestamp_sec)} style={styles.markerRow}>
              <View style={[styles.markerDot, { backgroundColor: ev?.color || COLORS.primary }]} />
              <Text style={styles.markerTime}>{m.timestamp_sec.toFixed(1)}s</Text>
              <Text style={styles.markerType}>{m.event_type.toUpperCase()}</Text>
              <Ionicons name="play-circle-outline" size={16} color={COLORS.secondary} style={{ marginRight: 8 }} />
              <TouchableOpacity testID={`marker-del-${m.id}`} onPress={() => removeMarker(m.id)}>
                <Ionicons name="trash-outline" size={16} color={COLORS.textMuted} />
              </TouchableOpacity>
            </TouchableOpacity>
          );
        })}

        {/* AI Analysis */}
        <View style={{ paddingHorizontal: 16, marginTop: 20 }}>
          <TouchableOpacity testID="run-ai-btn" onPress={runAI} disabled={analyzing} style={styles.aiBtn}>
            {analyzing ? <ActivityIndicator color="#fff" /> : <>
              <Ionicons name="sparkles" size={18} color="#fff" />
              <Text style={styles.aiBtnText}>RUN AI VISION ANALYSIS</Text>
            </>}
          </TouchableOpacity>
          {video.ai_analysis && (
            <View style={styles.aiOutput} testID="ai-output">
              <Text style={styles.aiOutputTitle}>SENSEI REPORT</Text>
              <Text style={styles.aiOutputText}>{video.ai_analysis}</Text>
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  topbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 12 },
  title: { color: COLORS.text, fontSize: 16, fontWeight: "900", letterSpacing: 1, flex: 1, marginHorizontal: 12, textAlign: "center" },
  player: { width: "100%", aspectRatio: 16 / 9, backgroundColor: "#000" },
  playerEmpty: { alignItems: "center", justifyContent: "center" },
  stopwatch: { padding: 16, alignItems: "center", gap: 12 },
  timeBig: { color: COLORS.text, fontSize: 42, fontWeight: "900", fontFamily: "monospace" },
  swBtn: { flexDirection: "row", alignItems: "center", padding: 12, paddingHorizontal: 18, gap: 6 },
  swBtnText: { color: "#fff", fontWeight: "900", letterSpacing: 1 },
  sectionLabel: { color: COLORS.primary, fontSize: 11, fontWeight: "900", letterSpacing: 2, paddingHorizontal: 16, marginTop: 16, marginBottom: 8 },
  timelineWrap: { paddingHorizontal: 16 },
  timelineTrack: { height: 28, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, position: "relative" },
  timelineDot: { position: "absolute", top: 8, width: 4, height: 12, marginLeft: -2 },
  timelineMeta: { color: COLORS.textMuted, fontSize: 11, marginTop: 6 },
  eventsGrid: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 12 },
  eventChip: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10, paddingVertical: 8, margin: 4, borderWidth: 1, gap: 4, backgroundColor: COLORS.surface },
  eventChipText: { fontSize: 11, fontWeight: "900", letterSpacing: 1 },
  markerRow: { flexDirection: "row", alignItems: "center", padding: 10, marginHorizontal: 16, marginTop: 6, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, gap: 10 },
  markerDot: { width: 8, height: 8 },
  markerTime: { color: COLORS.text, fontWeight: "900", fontFamily: "monospace", width: 60 },
  markerType: { color: COLORS.textMuted, fontSize: 11, fontWeight: "700", letterSpacing: 1, flex: 1 },
  aiBtn: { backgroundColor: COLORS.secondary, padding: 14, alignItems: "center", flexDirection: "row", justifyContent: "center", gap: 8 },
  aiBtnText: { color: "#fff", fontWeight: "900", letterSpacing: 2 },
  aiOutput: { backgroundColor: COLORS.surface, borderColor: COLORS.secondary, borderWidth: 1, padding: 14, marginTop: 12 },
  aiOutputTitle: { color: COLORS.secondary, fontSize: 12, fontWeight: "900", letterSpacing: 2, marginBottom: 8 },
  aiOutputText: { color: COLORS.text, fontSize: 13, lineHeight: 20 },
  externalCard: { backgroundColor: COLORS.surface, padding: 16, marginHorizontal: 12, borderWidth: 1, borderColor: COLORS.gold },
  externalThumb: { width: "100%", height: 180, marginBottom: 12, resizeMode: "cover" as any },
  platformPill: { alignSelf: "flex-start", backgroundColor: COLORS.gold, paddingHorizontal: 10, paddingVertical: 4 },
  platformPillText: { color: "#000", fontSize: 10, fontWeight: "900", letterSpacing: 2 },
  externalTitle: { color: COLORS.text, fontSize: 16, fontWeight: "900", marginTop: 8 },
  aiFightMeta: { color: COLORS.primary, fontSize: 12, marginTop: 6, fontWeight: "700" },
  aiFightMetaInline: { color: COLORS.primary, fontSize: 11, fontWeight: "700", paddingHorizontal: 12, marginTop: 4 },
  openPlatformBtn: { backgroundColor: COLORS.gold, padding: 12, marginTop: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  openPlatformText: { color: "#000", fontWeight: "900", letterSpacing: 1.5 },
  externalHint: { color: COLORS.textMuted, fontSize: 11, marginTop: 10, lineHeight: 16, fontStyle: "italic" },
  ytBar: { flexDirection: "row", alignItems: "center", padding: 8, backgroundColor: "#0F0F0F", gap: 10 },
  ytTime: { color: COLORS.text, fontFamily: Platform.select({ ios: "Menlo", android: "monospace" }), fontSize: 13, flex: 1 },
  ytExtBtn: { padding: 6, borderWidth: 1, borderColor: COLORS.gold },
});
