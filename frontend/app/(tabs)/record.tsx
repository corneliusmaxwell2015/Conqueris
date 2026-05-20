import { useState, useEffect, useCallback } from "react";
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, TextInput,
  Alert, ActivityIndicator, Platform, Modal,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { api, COLORS, Video } from "@/src/api";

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

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
        <Text style={styles.title}>CAPTURE FIGHT</Text>
        <Text style={styles.sub}>Record live or upload existing tape for AI breakdown</Text>

        <View style={styles.actions}>
          <TouchableOpacity testID="record-camera-btn" onPress={() => pick(true)} style={[styles.btn, styles.btnPrimary]}>
            <Ionicons name="radio-button-on" size={32} color="#fff" />
            <Text style={styles.btnText}>RECORD</Text>
            <Text style={styles.btnSub}>USE CAMERA</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="record-upload-btn" onPress={() => pick(false)} style={[styles.btn, styles.btnSecondary]}>
            <Ionicons name="cloud-upload" size={32} color={COLORS.text} />
            <Text style={styles.btnText}>UPLOAD</Text>
            <Text style={styles.btnSub}>FROM GALLERY</Text>
          </TouchableOpacity>
        </View>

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
  btn: { flex: 1, padding: 20, alignItems: "center", borderWidth: 1, borderColor: COLORS.border },
  btnPrimary: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  btnSecondary: { backgroundColor: COLORS.surface },
  btnText: { color: COLORS.text, fontSize: 16, fontWeight: "900", letterSpacing: 2, marginTop: 8 },
  btnSub: { color: COLORS.textMuted, fontSize: 10, letterSpacing: 1, marginTop: 2 },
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
