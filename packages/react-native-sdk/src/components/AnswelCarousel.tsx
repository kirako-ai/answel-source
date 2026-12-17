import React, { useState, useRef } from "react";
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  Dimensions,
  Image,
  Linking,
  type ViewStyle,
  type NativeSyntheticEvent,
  type NativeScrollEvent,
} from "react-native";
import { useMessengerSettings } from "../hooks/useMessengerSettings";
import { withPrimaryColor } from "../theme/theme";
import { FONT_SIZES, RADII, SPACING } from "../theme/tokens";
import { IconButton, PillButton } from "./ui";
import type { CarouselScreen, CarouselButton } from "@answel/sdk-core";
import type { Id } from "@answel/convex/dataModel";
import { sdkMutationRef, useSdkMutation } from "../internal/convex";
import { getSdkVisitorTransport } from "../internal/runtime";

const RECORD_CAROUSEL_IMPRESSION_REF = sdkMutationRef("carousels:recordImpression");

const { width: SCREEN_WIDTH } = Dimensions.get("window");

interface AnswelCarouselProps {
  carouselId: Id<"carousels">;
  screens: CarouselScreen[];
  onDismiss?: () => void;
  onComplete?: () => void;
  style?: ViewStyle;
  primaryColor?: string;
}

export function AnswelCarousel({
  carouselId,
  screens,
  onDismiss,
  onComplete,
  style,
  primaryColor,
}: AnswelCarouselProps) {
  const { theme: baseTheme } = useMessengerSettings();
  const theme = withPrimaryColor(baseTheme, primaryColor);
  const [currentIndex, setCurrentIndex] = useState(0);
  const flatListRef = useRef<FlatList>(null);
  const recordImpression = useSdkMutation<Record<string, unknown>, unknown>(
    RECORD_CAROUSEL_IMPRESSION_REF
  );

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const index = Math.round(event.nativeEvent.contentOffset.x / SCREEN_WIDTH);
    if (index !== currentIndex) {
      setCurrentIndex(index);
    }
  };

  const goToNext = () => {
    if (currentIndex < screens.length - 1) {
      flatListRef.current?.scrollToIndex({ index: currentIndex + 1, animated: true });
    } else {
      handleComplete();
    }
  };

  const handleComplete = async () => {
    const state = getSdkVisitorTransport();
    if (state.visitorId && state.sessionToken) {
      await recordImpression({
        carouselId,
        visitorId: state.visitorId,
        sessionToken: state.sessionToken,
        action: "completed",
        screenIndex: currentIndex,
      });
    }
    onComplete?.();
  };

  const handleDismiss = async () => {
    const state = getSdkVisitorTransport();
    if (state.visitorId && state.sessionToken) {
      await recordImpression({
        carouselId,
        visitorId: state.visitorId,
        sessionToken: state.sessionToken,
        action: "dismissed",
        screenIndex: currentIndex,
      });
    }
    onDismiss?.();
  };

  const handleButtonPress = async (button: CarouselButton) => {
    switch (button.action) {
      case "next":
        goToNext();
        break;
      case "dismiss":
        handleDismiss();
        break;
      case "url":
        if (button.url) {
          Linking.openURL(button.url);
        }
        break;
      case "deeplink":
        if (button.deepLink) {
          Linking.openURL(button.deepLink);
        }
        break;
    }
  };

  const renderScreen = ({ item }: { item: CarouselScreen }) => (
    <View style={[styles.screenContainer, { backgroundColor: theme.surfaceColor }]}>
      {item.imageUrl && (
        <Image source={{ uri: item.imageUrl }} style={styles.image} resizeMode="cover" />
      )}
      <View style={styles.contentContainer}>
        {item.title && <Text style={[styles.title, { color: theme.textColor }]}>{item.title}</Text>}
        {item.body && <Text style={[styles.body, { color: theme.textMuted }]}>{item.body}</Text>}
        {item.buttons && item.buttons.length > 0 && (
          <View style={styles.buttonsContainer}>
            {item.buttons.map((button, index) => (
              <PillButton
                key={index}
                title={button.text}
                theme={theme}
                variant={index === 0 ? "primary" : "ghost"}
                block
                onPress={() => handleButtonPress(button)}
              />
            ))}
          </View>
        )}
      </View>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.surfaceColor }, style]}>
      <View
        style={[
          styles.dismissButton,
          { backgroundColor: theme.surfaceColor, borderColor: theme.borderColor },
        ]}
      >
        <IconButton icon="x" theme={theme} onPress={handleDismiss} accessibilityLabel="Dismiss" />
      </View>

      <FlatList
        ref={flatListRef}
        data={screens}
        renderItem={renderScreen}
        keyExtractor={(item) => item.id}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={handleScroll}
        scrollEventThrottle={16}
      />

      <View style={styles.pagination}>
        {screens.map((_, index) => (
          <View
            key={index}
            style={[
              styles.paginationDot,
              { backgroundColor: theme.borderStrongColor },
              index === currentIndex && [
                styles.paginationDotActive,
                { backgroundColor: theme.textColor },
              ],
            ]}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  dismissButton: {
    position: "absolute",
    top: SPACING.xxl,
    right: SPACING.xxl,
    zIndex: 10,
    borderWidth: 1,
    borderRadius: RADII.control,
  },
  screenContainer: {
    width: SCREEN_WIDTH,
    flex: 1,
  },
  image: {
    width: "100%",
    height: "50%",
  },
  contentContainer: {
    flex: 1,
    padding: SPACING.xxxl,
    justifyContent: "center",
    alignItems: "center",
  },
  title: {
    fontSize: FONT_SIZES.display,
    fontWeight: "600",
    letterSpacing: -0.5,
    textAlign: "center",
    marginBottom: SPACING.lg,
  },
  body: {
    fontSize: FONT_SIZES.bodyLarge,
    textAlign: "center",
    lineHeight: 23,
    marginBottom: SPACING.xxxl,
  },
  buttonsContainer: {
    width: "100%",
    gap: SPACING.md,
  },
  pagination: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: 20,
    gap: SPACING.sm,
  },
  paginationDot: {
    width: 6,
    height: 6,
    borderRadius: RADII.pill,
  },
  paginationDotActive: {
    width: 18,
  },
});
