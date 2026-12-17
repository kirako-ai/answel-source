import React from "react";
import { View, Text, TouchableOpacity, StyleSheet, Linking } from "react-native";
import { useChecklists, type ChecklistId, type EligibleChecklist } from "../hooks/useChecklists";
import { useMessengerSettings, type AnswelTheme } from "../hooks/useMessengerSettings";
import { FONT_SIZES, RADII, SPACING } from "../theme/tokens";
import { Icon } from "./icons";
import { EmptyState, Label } from "./ui";

interface AnswelChecklistProps {
  onTaskAction?: (
    checklistId: ChecklistId,
    taskId: string,
    action: { type: string; url?: string }
  ) => void;
  onChecklistComplete?: (checklistId: ChecklistId) => void;
  style?: object;
}

function ChecklistItem({
  checklist,
  onTaskPress,
  onTaskAction,
  theme,
}: {
  checklist: EligibleChecklist;
  onTaskPress: (taskId: string) => void;
  onTaskAction?: (taskId: string, action: { type: string; url?: string }) => void;
  theme: AnswelTheme;
}) {
  const { checklist: data, progress } = checklist;
  const completedCount = progress?.completedTaskIds.length ?? 0;
  const totalCount = data.tasks.length;
  const progressPercent = totalCount > 0 ? (completedCount / totalCount) * 100 : 0;

  return (
    <View
      style={[styles.checklistCard, { backgroundColor: theme.cardColor, borderColor: theme.borderColor }]}
    >
      <View style={styles.checklistHeader}>
        <Text style={[styles.checklistName, { color: theme.textColor }]}>{data.name}</Text>
        <Label theme={theme}>
          {completedCount}/{totalCount}
        </Label>
      </View>

      {data.description && (
        <Text style={[styles.checklistDescription, { color: theme.textMuted }]}>
          {data.description}
        </Text>
      )}

      <View style={[styles.progressBarContainer, { backgroundColor: theme.borderColor }]}>
        <View
          style={[
            styles.progressBar,
            { width: `${progressPercent}%`, backgroundColor: theme.primaryColor },
          ]}
        />
      </View>

      <View style={styles.taskList}>
        {data.tasks.map((task) => {
          const isCompleted = progress?.completedTaskIds.includes(task.id) ?? false;

          return (
            <TouchableOpacity
              key={task.id}
              style={styles.taskItem}
              onPress={() => {
                if (!isCompleted) {
                  if (task.action) {
                    onTaskAction?.(task.id, task.action);
                    if (task.action.type === "url" && task.action.url) {
                      Linking.openURL(task.action.url);
                    }
                  }
                  if (task.completionType === "manual") {
                    onTaskPress(task.id);
                  }
                }
              }}
              disabled={isCompleted}
              activeOpacity={0.7}
            >
              <View
                style={[
                  styles.taskCheckbox,
                  { borderColor: theme.borderStrongColor },
                  isCompleted && {
                    backgroundColor: theme.primaryColor,
                    borderColor: theme.primaryColor,
                  },
                ]}
              >
                {isCompleted && <Icon name="check" color={theme.textOnPrimary} size={12} strokeWidth={3} />}
              </View>
              <View style={styles.taskContent}>
                <Text
                  style={[
                    styles.taskTitle,
                    { color: theme.textColor },
                    isCompleted && {
                      color: theme.textMuted,
                      textDecorationLine: "line-through" as const,
                    },
                  ]}
                >
                  {task.title}
                </Text>
                {task.description && (
                  <Text style={[styles.taskDescription, { color: theme.textMuted }]}>
                    {task.description}
                  </Text>
                )}
              </View>
              {task.action && !isCompleted && (
                <View style={styles.taskAction}>
                  <Icon name="arrow-right" color={theme.accentColor} size={16} />
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

export function AnswelChecklist({
  onTaskAction,
  onChecklistComplete,
  style,
}: AnswelChecklistProps) {
  const { theme } = useMessengerSettings();
  const { checklists, isLoading, completeTask, getProgress } = useChecklists();

  const handleTaskPress = async (checklistId: ChecklistId, taskId: string) => {
    await completeTask(checklistId, taskId);

    // Check if checklist is now complete
    const checklist = checklists.find((c) => c.checklist._id === checklistId);
    if (checklist) {
      const progress = getProgress(checklistId);
      const allCompleted = checklist.checklist.tasks.every((t) =>
        progress?.completedTaskIds.includes(t.id)
      );
      if (allCompleted) {
        onChecklistComplete?.(checklistId);
      }
    }
  };

  if (isLoading) {
    return null;
  }

  // Filter out completed checklists
  const activeChecklists = checklists.filter((c) => {
    const progress = c.progress;
    if (!progress) return true;
    return !progress.completedAt;
  });

  if (activeChecklists.length === 0) {
    return (
      <View style={[styles.emptyContainer, { backgroundColor: theme.surfaceColor }, style]}>
        <EmptyState
          theme={theme}
          icon="tasks"
          title="No tasks yet"
          description="Create checklists in the web app to see them here."
        />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.surfaceColor }, style]}>
      {activeChecklists.map((checklist) => (
        <ChecklistItem
          key={checklist.checklist._id}
          checklist={checklist}
          onTaskPress={(taskId) => handleTaskPress(checklist.checklist._id, taskId)}
          onTaskAction={(taskId, action) => onTaskAction?.(checklist.checklist._id, taskId, action)}
          theme={theme}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: SPACING.xl,
    gap: SPACING.lg,
  },
  emptyContainer: {
    flex: 1,
  },
  checklistCard: {
    borderWidth: 1,
    borderRadius: RADII.card,
    padding: SPACING.xl,
  },
  checklistHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SPACING.md,
    marginBottom: SPACING.xs,
  },
  checklistName: {
    fontSize: FONT_SIZES.bodyLarge,
    fontWeight: "600",
    flex: 1,
  },
  checklistDescription: {
    fontSize: FONT_SIZES.small,
    lineHeight: 19,
    marginBottom: SPACING.md,
  },
  progressBarContainer: {
    height: 2,
    borderRadius: 2,
    marginTop: SPACING.md,
    marginBottom: SPACING.lg,
    overflow: "hidden",
  },
  progressBar: {
    height: "100%",
    borderRadius: 2,
  },
  taskList: {
    gap: SPACING.xs,
  },
  taskItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingVertical: SPACING.md,
  },
  taskCheckbox: {
    width: 20,
    height: 20,
    borderRadius: RADII.badge,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
    marginRight: SPACING.lg,
    marginTop: 1,
  },
  taskContent: {
    flex: 1,
  },
  taskTitle: {
    fontSize: FONT_SIZES.body,
    fontWeight: "500",
  },
  taskDescription: {
    fontSize: FONT_SIZES.small,
    marginTop: SPACING.xxs,
  },
  taskAction: {
    marginLeft: SPACING.md,
    marginTop: 2,
  },
});
