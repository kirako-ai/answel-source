import React from "react";
import type { AnswelTheme } from "../hooks/useMessengerSettings";
import { Icon, type IconName } from "./icons";

interface TabIconProps {
  name: string;
  active: boolean;
  theme: AnswelTheme;
}

const TAB_ICONS: Record<string, IconName> = {
  home: "home",
  messages: "messages",
  help: "help",
  tours: "map",
  tasks: "tasks",
  tickets: "ticket",
};

export function TabIcon({ name, active, theme }: TabIconProps) {
  const color = active ? theme.textColor : theme.textMuted;
  return <Icon name={TAB_ICONS[name] ?? "home"} color={color} size={20} />;
}
