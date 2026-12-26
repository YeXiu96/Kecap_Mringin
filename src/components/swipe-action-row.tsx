import React, { ReactNode, useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import ReanimatedSwipeable, { SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import Animated, {
  interpolate,
  SharedValue,
  useAnimatedStyle,
} from "react-native-reanimated";
import { AppIcon } from "@/components/app-icon";
import { FontFamily, WireframeTheme } from "@/constants/theme";

const C = WireframeTheme.colors;

interface SwipeActionRowProps {
  children: ReactNode;
  onEdit: () => void;
  onDelete: () => void;
  index?: number;
}

function RightActions({
  drag,
  onEdit,
  onDelete,
  close,
}: {
  drag: SharedValue<number>;
  onEdit: () => void;
  onDelete: () => void;
  close: () => void;
}) {
  const animatedStyle = useAnimatedStyle(() => {
    const scale = interpolate(drag.value, [-136, -60, 0], [1, 0.92, 0.72], "clamp");
    const opacity = interpolate(drag.value, [-100, -24, 0], [1, 0.7, 0], "clamp");
    return {
      transform: [{ scale }],
      opacity,
    };
  });

  return (
    <Animated.View style={[s.actionsWrap, animatedStyle]}>
      <Pressable
        onPress={() => {
          close();
          onEdit();
        }}
        style={({ pressed }) => [s.actionBtn, s.editBtn, pressed && s.pressed]}
      >
        <AppIcon name="settings" size={18} color={C.primary} />
        <Text style={s.editText}>Edit</Text>
      </Pressable>

      <Pressable
        onPress={() => {
          close();
          onDelete();
        }}
        style={({ pressed }) => [s.actionBtn, s.deleteBtn, pressed && s.pressed]}
      >
        <AppIcon name="close" size={18} color={C.onPrimary} />
        <Text style={s.deleteText}>Hapus</Text>
      </Pressable>
    </Animated.View>
  );
}

export function SwipeActionRow({ children, onEdit, onDelete }: SwipeActionRowProps) {
  const swipeableRef = useRef<SwipeableMethods>(null);

  return (
    <ReanimatedSwipeable
      ref={swipeableRef}
      friction={1.8}
      rightThreshold={36}
      overshootRight={false}
      renderRightActions={(_progress, drag) => (
        <RightActions
          drag={drag}
          onEdit={onEdit}
          onDelete={onDelete}
          close={() => swipeableRef.current?.close()}
        />
      )}
    >
      <View style={s.rowContent}>{children}</View>
    </ReanimatedSwipeable>
  );
}

const s = StyleSheet.create({
  rowContent: {
    width: "100%",
  },
  actionsWrap: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 8,
    gap: 8,
  },
  actionBtn: {
    width: 64,
    height: "92%",
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
    gap: 4,
  },
  editBtn: {
    backgroundColor: C.primaryContainer,
    borderWidth: 1,
    borderColor: C.outline,
  },
  deleteBtn: {
    backgroundColor: C.error,
  },
  editText: {
    fontSize: 11,
    fontFamily: FontFamily.headingBold,
    color: C.primary,
  },
  deleteText: {
    fontSize: 11,
    fontFamily: FontFamily.headingBold,
    color: C.onPrimary,
  },
  pressed: {
    opacity: 0.78,
  },
});
