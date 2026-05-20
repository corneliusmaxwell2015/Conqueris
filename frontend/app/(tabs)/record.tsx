import { useState, useEffect, useCallback } from "react";
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, TextInput,
  Alert, ActivityIndicator, Platform, Modal, Image,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { api, COLORS, Video, UrlPreview } from "@/src/api";

// Convert a local URI to base64 (mobile + web compatible)
async function uriToBase64(uri: string): Promise<string> {
  const res = await fetch(uri);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const s = (reader.result as string) || "";
      resolve(s.split(",")[1] || "");
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export default function RecordTab() {
  const router = useRouter();
  const [videos, setVideos] = useState<Video[]>([]);
  const [uploading, setUploading] = useState(false);
  const [titleModal, setTitleModal] = useState<{ uri: string; mime: string; durationMs?: number } | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [urlModal, setUrlModal] = useState(false);
  const [importUrl, setImportUrl] = useState("");
  const [urlPreview, setUrlPreview] = useState<UrlPreview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [importing, setImporting] = useState(false);

  const load = async () => {
    try {
      setVideos(await api.listVideos());
    } catch {}
  };

  useFocusEffect(useCallback(() => { load(); }, []));

  const pick = async (fromCamera: boolean) => {
    const perm = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permission needed", "Please allow access to continue.");
      return;
    }
    const opts: ImagePicker.ImagePickerOptions = {
      mediaTypes: ["videos"],
      videoMaxDuration: 60,
      quality: 0.6,
    };
    const res = fromCamera
      ? await ImagePicker.launchCameraAsync(opts)
      : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    setTitleModal({ uri: asset.uri, mime: asset.mimeType || "video/mp4", durationMs: asset.duration ?? undefined });
    setNewTitle(`Session ${new Date().toLocaleDateString()}`);
  };

  const upload = async () => {
    if (!titleModal) return;
    setUploading(true);
    try {
      const b64 = await uriToBase64(titleModal.uri);
      const dataUri = `data:${titleModal.mime};base64,${b64}`;
      const v = await api.createVideo({
        title: newTitle || "Untitled",
        source: "upload",
        video_base64: dataUri,
        duration_sec: titleModal.durationMs ? titleModal.durationMs / 1000 : undefined,
      });
      setTitleModal(null);
      await load();
      router.push(`/video/${v.id}`);
    } catch (e: any) {
      Alert.alert("Upload failed", e.message || "Could not upload video");
    } finally {
      setUploading(false);
    }
  };

  const fetchPreview = async () => {
    if (!importUrl.trim()) return;
    setPreviewing(true);
    setUrlPreview(null);
    try {
      const p = await api.urlPreview(importUrl.trim());
      setUrlPreview(p);
    } catch (e: any) {
      Alert.alert("Preview failed", e.message || "Could not fetch URL");
    } finally {
      setPreviewing(false);
    }
  };

  const confirmImport = async () => {
    if (!importUrl.trim()) return;
    setImporting(true);
    try {
      const v = await api.importUrl(importUrl.trim(), true);
      setUrlModal(false);
      setImportUrl("");
      setUrlPreview(null);
      await load();
      router.push(`/video/${v.id}`);
    } catch (e: any) {
      Alert.alert("Import failed", e.message || "Could not import");
    } finally {
      setImporting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
        <Text style={styles.title}>CAPTURE FIGHT</Text>
        <Text style={styles.sub}>Record live or upload existing tape for AI breakdown</Text>

        <View style={styles.actions}>
          <TouchableOpacity testID="record-camera-btn" onPress={() => pick(true)} style={[styles.btn, styles.btnPrimary]}>
            <Ionicons name="radio-button-on" size={28} color="#fff" />
            <Text style={styles.btnText}>RECORD</Text>
            <Text style={styles.btnSub}>CAMERA</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="record-upload-btn" onPress={() => pick(false)} style={[styles.btn, styles.btnSecondary]}>
            <Ionicons name="cloud-upload" size={28} color={COLORS.text} />
            <Text style={styles.btnText}>UPLOAD</Text>
            <Text style={styles.btnSub}>GALLERY</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="record-url-btn" onPress={() => setUrlModal(true)} style={[styles.btn, styles.btnUrl]}>
            <Ionicons name="link" size={28} color={COLORS.gold} />
            <Text style={styles.btnText}>IMPORT</Text>
            <Text style={styles.btnSub}>FROM URL</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.platformsRow}>
          ▸ YouTube · ESPN · Paramount+ · UFC Fight Pass · DAZN · Vimeo · Twitch · X · Instagram
        </Text>

        <Text style={[styles.title, { marginTop: 24, fontSize: 14 }]}>YOUR TAPE LIBRARY</Text>
        {videos.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No videos yet. Capture your first round above.</Text>
          </View>
        ) : (
          videos.map((v) => (
            <TouchableOpacity
              testID={`record-video-row-${v.id}`}
              key={v.id}
              style={styles.videoRow}
              onPress={() => router.push(`/video/${v.id}`)}
            >
              <View style={styles.videoThumb}>
                <Ionicons name="play" size={20} color="#fff" />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.videoTitle} numberOfLines={1}>{v.title}</Text>
                <Text style={styles.videoMeta}>
                  {v.duration_sec ? `${Math.round(v.duration_sec)}s · ` : ""}
                  {v.markers.length} markers · {v.source.toUpperCase()}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
            </TouchableOpacity>
          ))
        )}
      </ScrollView>

      <Modal visible={urlModal} transparent animationType="fade">
        <View style={styles.modalWrap}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>IMPORT FIGHT URL</Text>
            <Text style={styles.modalHint}>
              Paste any fight URL — YouTube, ESPN, Paramount+, UFC Fight Pass, DAZN, etc. AI will identify the fight.
            </Text>
            <TextInput
              testID="import-url-input"
              value={importUrl}
              onChangeText={setImportUrl}
              placeholder="https://..."
              placeholderTextColor={COLORS.textMuted}
              style={styles.input}
              autoCapitalize="none"
              keyboardType="url"
            />
            <TouchableOpacity testID="url-preview-btn" onPress={fetchPreview} disabled={previewing || !importUrl.trim()} style={[styles.modalBtn, { backgroundColor: COLORS.surfaceElevated, marginTop: 10 }]}>
              {previewing ? <ActivityIndicator color="#fff" /> : <Text style={[styles.modalBtnText, { color: COLORS.text }]}>FETCH PREVIEW</Text>}
            </TouchableOpacity>

            {urlPreview && (
              <View style={styles.previewBox} testID="url-preview-box">
                {urlPreview.thumbnail_url ? (
                  <Image source={{ uri: urlPreview.thumbnail_url }} style={styles.previewImg} />
                ) : null}
                <View style={styles.platformBadge}>
                  <Text style={styles.platformBadgeText}>{(urlPreview.platform || "OTHER").toUpperCase()}</Text>
                </View>
                <Text style={styles.previewTitle} numberOfLines={2}>{urlPreview.title || "Untitled"}</Text>
                {urlPreview.description && (
                  <Text style={styles.previewDesc} numberOfLines={3}>{urlPreview.description}</Text>
                )}
              </View>
            )}

            <View style={{ flexDirection: "row", marginTop: 14 }}>
              <TouchableOpacity testID="url-cancel-btn" onPress={() => { setUrlModal(false); setImportUrl(""); setUrlPreview(null); }} style={[styles.modalBtn, { backgroundColor: COLORS.surfaceElevated, marginRight: 8 }]}>
                <Text style={[styles.modalBtnText, { color: COLORS.textMuted }]}>CANCEL</Text>
              </TouchableOpacity>
              <TouchableOpacity testID="url-import-btn" onPress={confirmImport} disabled={importing || !importUrl.trim()} style={[styles.modalBtn, { backgroundColor: COLORS.gold, flex: 1, opacity: (importing || !importUrl.trim()) ? 0.5 : 1 }]}>
                {importing ? <ActivityIndicator color="#000" /> : <Text style={[styles.modalBtnText, { color: "#000" }]}>IMPORT + AI ID</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={!!titleModal} transparent animationType="fade">
        <View style={styles.modalWrap}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>NAME THIS TAPE</Text>
            <TextInput
              testID="upload-title-input"
              value={newTitle}
              onChangeText={setNewTitle}
              placeholder="e.g. Sparring Round 3"
              placeholderTextColor={COLORS.textMuted}
              style={styles.input}
            />
            <View style={{ flexDirection: "row", marginTop: 16 }}>
              <TouchableOpacity
                testID="upload-cancel-btn"
                onPress={() => setTitleModal(null)}
                style={[styles.modalBtn, { backgroundColor: COLORS.surfaceElevated, marginRight: 8 }]}
              >
                <Text style={[styles.modalBtnText, { color: COLORS.textMuted }]}>CANCEL</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="upload-confirm-btn"
                onPress={upload}
                disabled={uploading}
                style={[styles.modalBtn, { backgroundColor: COLORS.primary, flex: 1 }]}
              >
                {uploading ? <ActivityIndicator color="#fff" /> : <Text style={styles.modalBtnText}>SAVE TAPE</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  title: { color: COLORS.text, fontSize: 22, fontWeight: "900", letterSpacing: 2 },
  sub: { color: COLORS.textMuted, fontSize: 12, marginTop: 4, letterSpacing: 1 },
  actions: { flexDirection: "row", marginTop: 24, gap: 12 },
  btn: { flex: 1, padding: 16, alignItems: "center", borderWidth: 1, borderColor: COLORS.border },
  btnPrimary: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  btnSecondary: { backgroundColor: COLORS.surface },
  btnUrl: { backgroundColor: COLORS.surface, borderColor: COLORS.gold },
  btnText: { color: COLORS.text, fontSize: 14, fontWeight: "900", letterSpacing: 2, marginTop: 6 },
  btnSub: { color: COLORS.textMuted, fontSize: 9, letterSpacing: 1, marginTop: 2 },
  platformsRow: { color: COLORS.textMuted, fontSize: 10, marginTop: 10, letterSpacing: 0.5 },
  previewBox: { backgroundColor: COLORS.surfaceElevated, padding: 12, marginTop: 10, borderWidth: 1, borderColor: COLORS.border },
  previewImg: { width: "100%", height: 120, marginBottom: 8, resizeMode: "cover" as any },
  platformBadge: { alignSelf: "flex-start", backgroundColor: COLORS.gold, paddingHorizontal: 8, paddingVertical: 2, marginBottom: 6 },
  platformBadgeText: { color: "#000", fontSize: 9, fontWeight: "900", letterSpacing: 1.5 },
  previewTitle: { color: COLORS.text, fontSize: 14, fontWeight: "700" },
  previewDesc: { color: COLORS.textMuted, fontSize: 11, marginTop: 4 },
  modalHint: { color: COLORS.textMuted, fontSize: 11, marginBottom: 10, lineHeight: 16 },
  empty: { padding: 24, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, marginTop: 12, alignItems: "center" },
  emptyText: { color: COLORS.textMuted, fontSize: 13, textAlign: "center" },
  videoRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: 8,
  },
  videoThumb: { width: 40, height: 40, backgroundColor: COLORS.primary, alignItems: "center", justifyContent: "center" },
  videoTitle: { color: COLORS.text, fontSize: 14, fontWeight: "700" },
  videoMeta: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
  modalWrap: { flex: 1, backgroundColor: "rgba(0,0,0,0.85)", padding: 24, justifyContent: "center" },
  modalCard: { backgroundColor: COLORS.surface, padding: 20, borderWidth: 1, borderColor: COLORS.border },
  modalTitle: { color: COLORS.text, fontSize: 14, fontWeight: "900", letterSpacing: 2, marginBottom: 12 },
  input: { backgroundColor: COLORS.surfaceElevated, color: COLORS.text, padding: 12, borderWidth: 1, borderColor: COLORS.border },
  modalBtn: { padding: 14, alignItems: "center", flex: 1 },
  modalBtnText: { color: "#fff", fontWeight: "900", letterSpacing: 2 },
});
