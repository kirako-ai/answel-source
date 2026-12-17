"use client";

import { useState, useEffect } from "react";
import { Button, EmptyState, SettingGroup, Switch } from "@answel/ui";
import { normalizeUnknownError, type ErrorFeedbackMessage } from "@answel/web-shared";
import {
  getDefaultHomeTabs,
  normalizeHomeTabs,
  type HomeCard,
  type HomeCardType,
  type HomeDefaultSpace,
  type HomeTab,
  type HomeTabId,
  type HomeVisibility,
} from "@answel/types";
import { Home, Plus, X, GripVertical, Search, MessageSquare, FileText } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { ErrorFeedbackBanner } from "@/components/ErrorFeedbackBanner";
import { useHomeSettingsSectionConvex } from "./hooks/useSettingsSectionsConvex";

// Card type definitions for Home settings
const CARD_TYPES = [
  {
    type: "welcome",
    label: "Welcome Header",
    icon: Home,
    description: "Logo, greeting, and team intro",
  },
  { type: "search", label: "Search Help", icon: Search, description: "Inline article search" },
  {
    type: "conversations",
    label: "Recent Conversations",
    icon: MessageSquare,
    description: "Show active threads",
  },
  {
    type: "startConversation",
    label: "Start Conversation",
    icon: Plus,
    description: "CTA to begin messaging",
  },
  {
    type: "featuredArticles",
    label: "Featured Articles",
    icon: FileText,
    description: "Curated help content",
  },
] as const satisfies ReadonlyArray<{
  type: HomeCardType;
  label: string;
  icon: typeof Home;
  description: string;
}>;

// Cards the widget no longer renders (the Announcements card, #510) stay valid in stored
// configs but are hidden here. Saving drops them.
function isOfferedCard(card: HomeCard): boolean {
  return CARD_TYPES.some((cardType) => cardType.type === card.type);
}

const TAB_TYPES = [
  {
    id: "home",
    label: "Home",
    description: "Landing space with customizable cards",
    locked: false,
  },
  {
    id: "messages",
    label: "Messages",
    description: "Conversation list and message composer",
    locked: true,
  },
  {
    id: "help",
    label: "Help Center",
    description: "Knowledge base browsing and search",
    locked: false,
  },
  {
    id: "tours",
    label: "Product Tours",
    description: "Interactive walkthrough launcher",
    locked: false,
  },
  {
    id: "tasks",
    label: "Tasks",
    description: "Checklist progress and guided tasks",
    locked: false,
  },
  {
    id: "tickets",
    label: "Tickets",
    description: "Support ticket list and creation",
    locked: false,
  },
] as const satisfies ReadonlyArray<{
  id: HomeTabId;
  label: string;
  description: string;
  locked: boolean;
}>;

const selectClassName =
  "h-9 rounded-lg border border-border bg-surface px-3 text-sm text-foreground disabled:opacity-60";

export function HomeSettingsSection({
  workspaceId,
}: {
  workspaceId?: Id<"workspaces">;
}): React.JSX.Element | null {
  const { homeConfig, toggleHomeEnabled, updateHomeConfig } =
    useHomeSettingsSectionConvex(workspaceId);

  const [enabled, setEnabled] = useState(false);
  const [cards, setCards] = useState<HomeCard[]>([]);
  const [tabs, setTabs] = useState<HomeTab[]>(() => getDefaultHomeTabs());
  const [defaultSpace, setDefaultSpace] = useState<HomeDefaultSpace>("messages");
  const [isSaving, setIsSaving] = useState(false);
  const [showAddCard, setShowAddCard] = useState(false);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [errorFeedback, setErrorFeedback] = useState<ErrorFeedbackMessage | null>(null);

  useEffect(() => {
    if (homeConfig) {
      setEnabled(homeConfig.enabled);
      setCards(homeConfig.cards.filter(isOfferedCard));
      setDefaultSpace(homeConfig.defaultSpace);
      setTabs(normalizeHomeTabs(homeConfig.tabs));
    }
  }, [homeConfig]);

  const handleSave = async () => {
    if (!workspaceId) return;
    setErrorFeedback(null);
    setIsSaving(true);
    try {
      await updateHomeConfig({
        workspaceId,
        homeConfig: {
          enabled,
          cards,
          defaultSpace,
          tabs: normalizeHomeTabs(tabs),
        },
      });
    } catch (error) {
      console.error("Failed to save home settings:", error);
      setErrorFeedback(
        normalizeUnknownError(error, {
          fallbackMessage: "Failed to save home settings",
          nextAction: "Review home tab/card changes and try again.",
        })
      );
    } finally {
      setIsSaving(false);
    }
  };

  // Until the saved config arrives, `enabled` is only the default: don't show or toggle it.
  const isLoading = homeConfig === undefined;

  const handleToggleEnabled = async () => {
    if (!workspaceId || isLoading) return;
    const newEnabled = !enabled;
    setEnabled(newEnabled);
    try {
      await toggleHomeEnabled({ workspaceId, enabled: newEnabled });
    } catch (error) {
      console.error("Failed to toggle home:", error);
      setEnabled(!newEnabled);
    }
  };

  const addCard = (type: HomeCardType) => {
    const newCard: HomeCard = {
      id: `${type}-${Date.now()}`,
      type,
      visibleTo: "all",
    };
    setCards([...cards, newCard]);
    setShowAddCard(false);
  };

  const removeCard = (id: string) => {
    setCards(cards.filter((c) => c.id !== id));
  };

  const updateCardVisibility = (id: string, visibleTo: HomeVisibility) => {
    setCards(cards.map((c) => (c.id === id ? { ...c, visibleTo } : c)));
  };

  const updateTabVisibility = (id: HomeTabId, visibleTo: HomeVisibility) => {
    setTabs(
      tabs.map((tab) =>
        tab.id === id ? { ...tab, visibleTo: id === "messages" ? "all" : visibleTo } : tab
      )
    );
  };

  const updateTabEnabled = (id: HomeTabId, enabledValue: boolean) => {
    if (id === "messages") {
      return;
    }
    setTabs(tabs.map((tab) => (tab.id === id ? { ...tab, enabled: enabledValue } : tab)));
  };

  const handleDragStart = (index: number) => {
    setDraggedIndex(index);
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === index) return;

    const newCards = [...cards];
    const [draggedCard] = newCards.splice(draggedIndex, 1);
    newCards.splice(index, 0, draggedCard);
    setCards(newCards);
    setDraggedIndex(index);
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
  };

  const getCardIcon = (type: HomeCardType) => {
    const cardDef = CARD_TYPES.find((c) => c.type === type);
    return cardDef?.icon ?? Home;
  };

  const getCardLabel = (type: HomeCardType) => {
    const cardDef = CARD_TYPES.find((c) => c.type === type);
    return cardDef?.label ?? type;
  };

  if (!workspaceId) return null;

  return (
    <SettingGroup
      title="Messenger Home"
      description="Configure a customizable Home space as the default entry point for your messenger. Add cards to help visitors find answers and take action."
      icon={<Home />}
      headerAction={
        <Switch
          checked={enabled}
          onCheckedChange={() => void handleToggleEnabled()}
          disabled={isLoading}
          aria-label="Enable Messenger Home"
        />
      }
    >
      {errorFeedback && (
        <div className="px-5 pt-4">
          <ErrorFeedbackBanner feedback={errorFeedback} />
        </div>
      )}

      {isLoading && (
        <p className="px-5 py-6 text-center text-sm text-muted-foreground">
          Loading Home settings...
        </p>
      )}

      {!isLoading && enabled && (
        <>
          <div className="space-y-2 px-5 py-4">
            <label className="text-sm font-medium text-foreground" htmlFor="home-default-space">
              Default Space (when Home is disabled)
            </label>
            <select
              id="home-default-space"
              value={defaultSpace}
              onChange={(e) => setDefaultSpace(e.target.value as HomeDefaultSpace)}
              className={`${selectClassName} w-full sm:w-auto sm:min-w-[11rem]`}
            >
              <option value="home">Home</option>
              <option value="messages">Messages</option>
              <option value="help">Help Center</option>
            </select>
          </div>

          <div className="space-y-3 px-5 py-4">
            <p className="text-sm font-medium text-foreground">Messenger Tabs</p>
            <div className="space-y-2">
              {TAB_TYPES.map((tabType) => {
                const tab = tabs.find((item) => item.id === tabType.id) ?? {
                  id: tabType.id,
                  enabled: true,
                  visibleTo: "all" as const,
                };
                const toggleDisabled = tabType.locked;
                const visibilityDisabled = tabType.locked;

                return (
                  <div
                    key={tabType.id}
                    className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-3 sm:flex-row sm:items-center sm:gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-foreground">{tabType.label}</p>
                      <p className="text-xs text-muted-foreground">{tabType.description}</p>
                    </div>
                    <select
                      value={tab.visibleTo}
                      onChange={(e) =>
                        updateTabVisibility(tabType.id, e.target.value as HomeVisibility)
                      }
                      disabled={visibilityDisabled}
                      aria-label={`${tabType.label} visibility`}
                      className={selectClassName}
                    >
                      <option value="all">All</option>
                      <option value="visitors">Visitors only</option>
                      <option value="users">Users only</option>
                    </select>
                    <Switch
                      checked={tab.enabled}
                      onCheckedChange={(checked) => updateTabEnabled(tabType.id, checked)}
                      disabled={toggleDisabled}
                      aria-label={`${tabType.label} enabled`}
                    />
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">
              The Messages tab stays enabled for all visitors, matching Intercom-style behavior.
            </p>
          </div>

          <div className="space-y-3 px-5 py-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-foreground">Home Cards</p>
              <Button variant="outline" size="sm" onClick={() => setShowAddCard(!showAddCard)}>
                <Plus className="h-4 w-4" />
                Add Card
              </Button>
            </div>

            {showAddCard && (
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-surface-2/50 p-4">
                {CARD_TYPES.map((cardType) => {
                  const Icon = cardType.icon;
                  const isAdded = cards.some((c) => c.type === cardType.type);
                  return (
                    <button
                      key={cardType.type}
                      type="button"
                      onClick={() => !isAdded && addCard(cardType.type)}
                      disabled={isAdded}
                      className={`flex items-start gap-3 rounded-xl border border-border p-3 text-left transition-colors ${
                        isAdded
                          ? "cursor-not-allowed bg-surface-2 opacity-50"
                          : "bg-surface hover:bg-surface-2"
                      }`}
                    >
                      <Icon className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
                      <div>
                        <p className="text-sm font-medium text-foreground">{cardType.label}</p>
                        <p className="text-xs text-muted-foreground">{cardType.description}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {cards.length === 0 ? (
              <EmptyState
                icon={<Home />}
                title="No cards added yet"
                description='Click "Add Card" to get started'
                className="py-8"
              />
            ) : (
              <div className="space-y-2">
                {cards.map((card, index) => {
                  const Icon = getCardIcon(card.type);
                  return (
                    <div
                      key={card.id}
                      draggable
                      onDragStart={() => handleDragStart(index)}
                      onDragOver={(e) => handleDragOver(e, index)}
                      onDragEnd={handleDragEnd}
                      className={`flex items-center gap-3 rounded-xl border border-border bg-surface p-3 ${
                        draggedIndex === index ? "opacity-50" : ""
                      }`}
                    >
                      <GripVertical className="h-5 w-5 cursor-grab text-muted-foreground" />
                      <Icon className="h-5 w-5 shrink-0 text-muted-foreground" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-foreground">
                          {getCardLabel(card.type)}
                        </p>
                      </div>
                      <select
                        value={card.visibleTo}
                        onChange={(e) =>
                          updateCardVisibility(card.id, e.target.value as HomeVisibility)
                        }
                        aria-label={`${getCardLabel(card.type)} visibility`}
                        className={selectClassName}
                      >
                        <option value="all">All</option>
                        <option value="visitors">Visitors only</option>
                        <option value="users">Users only</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => removeCard(card.id)}
                        className="rounded-full p-1 text-muted-foreground hover:text-destructive"
                        aria-label={`Remove ${getCardLabel(card.type)}`}
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="px-5 py-4">
            <div className="rounded-xl border border-border bg-surface-2/40 p-4">
              <p className="mb-3 text-center text-xs text-muted-foreground">Home Preview</p>
              <div className="mx-auto max-w-xs overflow-hidden rounded-xl border border-border bg-background">
                <div className="bg-primary p-3 text-sm font-medium text-primary-foreground">
                  Home
                </div>
                <div className="space-y-2 p-3">
                  {cards.map((card) => {
                    const Icon = getCardIcon(card.type);
                    return (
                      <div
                        key={card.id}
                        className="flex items-center gap-2 rounded-lg bg-surface-2 p-2 text-xs text-foreground"
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{getCardLabel(card.type)}</span>
                      </div>
                    );
                  })}
                  {cards.length === 0 && (
                    <p className="py-4 text-center text-xs text-muted-foreground">
                      Add cards to see preview
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end px-5 py-4">
            <Button onClick={handleSave} disabled={isSaving} className="w-full sm:w-auto">
              {isSaving ? "Saving..." : "Save Home Settings"}
            </Button>
          </div>
        </>
      )}

      {!isLoading && !enabled && (
        <div className="p-5">
          <EmptyState
            icon={<Home />}
            title="Messenger Home is off"
            description="Enable Messenger Home to configure cards. The Home space provides a customizable entry point for your messenger."
          />
        </div>
      )}
    </SettingGroup>
  );
}
