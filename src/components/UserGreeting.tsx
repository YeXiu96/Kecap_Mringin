import { useAuth } from "@/context/AuthContext";
import { StyleSheet, Text, View } from "react-native";

export function UserGreeting() {
  const { user, lastEvent } = useAuth();

  const fullName =
    (user?.user_metadata?.full_name as string | undefined) ||
    user?.email?.split("@")[0] ||
    "Pelanggan";

  return (
    <View style={s.box}>
      <Text style={s.hello}>Halo, {fullName} 👋</Text>
      <Text style={s.email}>{user?.email}</Text>
      {lastEvent && <Text style={s.event}>Status sesi: {lastEvent}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  box: { flex: 1 },
  hello: { fontSize: 16, fontWeight: "700", color: "#451a03" },
  email: { fontSize: 12, color: "#6b7280", marginTop: 2 },
  event: { fontSize: 10, color: "#16a34a", marginTop: 2, fontWeight: "600" },
});