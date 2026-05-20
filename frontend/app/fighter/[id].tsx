import { useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Image, ImageBackground, TouchableOpacity } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { api, COLORS, Fighter } from "@/src/api";

export default function FighterDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [f, setF] = useState<Fighter | null>(null);

  useEffect(() => {
    if (id) api.getFighter(id).then(setF).catch(() => {});
  }, [id]);

  if (!f) {
    return (
      <SafeAreaView style={styles.safe}>
        <Text style={{ color: COLORS.textMuted, padding: 16 }}>Loading...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["bottom"]}>
      <ScrollView>
        <ImageBackground
          source={{ uri: f.image_url || "https://images.pexels.com/photos/29015508/pexels-photo-29015508.jpeg" }}
          style={styles.hero}
        >
          <LinearGradient colors={["rgba(10,10,10,0.3)", "rgba(10,10,10,1)"]} style={StyleSheet.absoluteFill} />
          <SafeAreaView edges={["top"]} style={{ flex: 1, justifyContent: "space-between" }}>
            <TouchableOpacity testID="back-btn" onPress={() => router.back()} style={styles.backBtn}>
              <Ionicons name="chevron-back" size={26} color="#fff" />
            </TouchableOpacity>
            <View style={{ padding: 16 }}>
              <Text style={styles.heroDisc}>{f.discipline.toUpperCase()}</Text>
              <Text style={styles.heroName}>{f.name.toUpperCase()}</Text>
              {f.nickname && <Text style={styles.heroNick}>"{f.nickname}"</Text>}
              <Text style={styles.heroRecord}>{f.record}</Text>
            </View>
          </SafeAreaView>
        </ImageBackground>

        <View style={{ padding: 16 }}>
          <Text style={styles.section}>BIOMETRICS</Text>
          <View style={styles.bioGrid}>
            <Bio label="HEIGHT" value={`${f.height_in}"`} />
            <Bio label="REACH" value={`${f.reach_in}"`} />
            <Bio label="WEIGHT" value={`${f.weight_lbs} lbs`} />
            <Bio label="STANCE" value={f.stance} />
          </View>

          <Text style={styles.section}>FIGHT IQ MATRIX</Text>
          <Bar label="SPEED" value={f.speed} />
          <Bar label="POWER" value={f.power} />
          <Bar label="AGILITY" value={f.agility} />
          <Bar label="FIGHT IQ" value={f.fight_iq} />

          <Text style={styles.section}>STRIKING</Text>
          <Bar label="BOXING" value={f.boxing} />
          <Bar label="MUAY THAI" value={f.muay_thai} />
          <Bar label="KARATE" value={f.karate} />

          <Text style={styles.section}>GRAPPLING</Text>
          <Bar label="WRESTLING" value={f.wrestling} />
          <Bar label="BJJ" value={f.bjj} />

          <Text style={styles.section}>BIO</Text>
          <Text style={styles.bio}>{f.bio}</Text>

          <TouchableOpacity
            testID="fighter-counter-btn"
            onPress={() => router.push({ pathname: "/(tabs)/coach", params: { opponent: f.id } })}
            style={styles.cta}
          >
            <Ionicons name="flash" size={18} color="#fff" />
            <Text style={styles.ctaText}>BUILD COUNTER-STYLE</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const Bio = ({ label, value }: { label: string; value: string }) => (
  <View style={styles.bioCell}>
    <Text style={styles.bioLabel}>{label}</Text>
    <Text style={styles.bioValue}>{value}</Text>
  </View>
);

const Bar = ({ label, value }: { label: string; value: number }) => (
  <View style={styles.barRow}>
    <Text style={styles.barLabel}>{label}</Text>
    <View style={styles.barTrack}>
      <View style={[styles.barFill, { width: `${value}%`, backgroundColor: value >= 90 ? COLORS.primary : value >= 70 ? COLORS.secondary : COLORS.textMuted }]} />
    </View>
    <Text style={styles.barValue}>{value}</Text>
  </View>
);

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  hero: { height: 340 },
  backBtn: { padding: 12, marginLeft: 4, marginTop: 4 },
  heroDisc: { color: COLORS.primary, fontSize: 11, letterSpacing: 3, fontWeight: "700" },
  heroName: { color: COLORS.text, fontSize: 32, fontWeight: "900", letterSpacing: 1, marginTop: 4 },
  heroNick: { color: COLORS.textMuted, fontSize: 14, fontStyle: "italic", marginTop: 2 },
  heroRecord: { color: COLORS.text, fontSize: 18, fontWeight: "900", letterSpacing: 2, marginTop: 8 },
  section: { color: COLORS.primary, fontSize: 12, fontWeight: "900", letterSpacing: 2, marginTop: 20, marginBottom: 10 },
  bioGrid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4 },
  bioCell: { width: "50%", padding: 4 },
  bioLabel: { color: COLORS.textMuted, fontSize: 10, letterSpacing: 1.5, fontWeight: "700" },
  bioValue: { color: COLORS.text, fontSize: 18, fontWeight: "900", marginTop: 2 },
  barRow: { flexDirection: "row", alignItems: "center", marginBottom: 8 },
  barLabel: { color: COLORS.textMuted, fontSize: 11, fontWeight: "700", letterSpacing: 1, width: 90 },
  barTrack: { flex: 1, height: 8, backgroundColor: COLORS.surfaceElevated },
  barFill: { height: 8 },
  barValue: { color: COLORS.text, fontSize: 12, fontWeight: "900", width: 32, textAlign: "right" },
  bio: { color: COLORS.text, fontSize: 14, lineHeight: 22 },
  cta: { backgroundColor: COLORS.primary, padding: 16, marginTop: 24, alignItems: "center", flexDirection: "row", justifyContent: "center", gap: 8 },
  ctaText: { color: "#fff", fontWeight: "900", letterSpacing: 2, fontSize: 14 },
});
