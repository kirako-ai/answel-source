import { View, Modal as RNModal, TouchableOpacity, TouchableWithoutFeedback } from "react-native";
import { ReactNode } from "react";
import { Text } from "./Themed";
import { createUseStyles } from "../theme";

interface ModalProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}

export function Modal({ visible, onClose, title, children }: ModalProps) {
  const styles = useStyles();
  return (
    <RNModal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.overlay}>
          <TouchableWithoutFeedback>
            <View style={styles.content}>
              <Text style={styles.title}>{title}</Text>
              {children}
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </RNModal>
  );
}

interface ModalButtonsProps {
  onCancel: () => void;
  onConfirm: () => void;
  cancelText?: string;
  confirmText?: string;
  isLoading?: boolean;
  disabled?: boolean;
}

export function ModalButtons({
  onCancel,
  onConfirm,
  cancelText = "Cancel",
  confirmText = "Confirm",
  isLoading = false,
  disabled = false,
}: ModalButtonsProps) {
  const styles = useStyles();
  return (
    <View style={styles.buttons}>
      <TouchableOpacity style={styles.cancelButton} onPress={onCancel} disabled={isLoading}>
        <Text style={styles.cancelText}>{cancelText}</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.confirmButton, (disabled || isLoading) && styles.buttonDisabled]}
        onPress={onConfirm}
        disabled={disabled || isLoading}
      >
        <Text style={styles.confirmText}>{isLoading ? "..." : confirmText}</Text>
      </TouchableOpacity>
    </View>
  );
}

const useStyles = createUseStyles((t) => ({
  overlay: {
    flex: 1,
    backgroundColor: t.colors.overlay,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  content: {
    backgroundColor: t.colors.surface,
    borderRadius: t.radii.card,
    borderWidth: 1,
    borderColor: t.colors.border,
    padding: 24,
    width: "100%",
    maxWidth: 400,
  },
  title: {
    fontSize: 18,
    fontWeight: "600",
    marginBottom: 16,
    textAlign: "center",
  },
  buttons: {
    flexDirection: "row",
    gap: 12,
    marginTop: 8,
  },
  cancelButton: {
    flex: 1,
    padding: 14,
    borderRadius: t.radii.button,
    borderWidth: 1,
    borderColor: t.colors.borderStrong,
    alignItems: "center",
  },
  cancelText: {
    fontSize: 14,
    fontWeight: "600",
    color: t.colors.textMuted,
  },
  // Main action of the dialog: accent, the only one on screen
  confirmButton: {
    flex: 1,
    padding: 14,
    borderRadius: t.radii.button,
    backgroundColor: t.colors.accent,
    alignItems: "center",
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  confirmText: {
    fontSize: 14,
    fontWeight: "600",
    color: t.colors.accentFg,
  },
}));
