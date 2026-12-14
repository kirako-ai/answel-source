import { useState } from "react";
import { TouchableOpacity, StyleSheet, type StyleProp, type TextStyle } from "react-native";
import { Text } from "./Themed";
import { getMessageTextView, type TranslatableMessage } from "../utils/messageTranslation";

// Automatic translation (#69): the text of a message with its translation toggle and states.
export function MessageText({
  message,
  textStyle,
  noteStyle,
}: {
  message: TranslatableMessage;
  textStyle: StyleProp<TextStyle>;
  // Colors of the toggle and the status lines, to read on the bubble
  noteStyle: StyleProp<TextStyle>;
}) {
  const [showAlternate, setShowAlternate] = useState(false);
  const { text, toggleLabel } = getMessageTextView(message, showAlternate);

  return (
    <>
      <Text style={textStyle}>{text}</Text>
      {toggleLabel ? (
        <TouchableOpacity
          onPress={() => setShowAlternate((value) => !value)}
          accessibilityRole="button"
        >
          <Text style={[styles.note, styles.toggle, noteStyle]}>{toggleLabel}</Text>
        </TouchableOpacity>
      ) : null}
      {message.translationStatus === "pending" ? (
        <Text style={[styles.note, noteStyle]}>Translating, not sent yet</Text>
      ) : null}
      {message.translationStatus === "failed" ? (
        <Text style={[styles.note, styles.failed, noteStyle]}>
          Translation failed, sent as written
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  note: {
    fontSize: 12,
    marginTop: 4,
  },
  toggle: {
    textDecorationLine: "underline",
  },
  failed: {
    fontWeight: "600",
  },
});
