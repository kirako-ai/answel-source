import { StyleSheet } from "react-native";
import { FONT_SIZES, FONTS, RADII, SPACING } from "../../theme/tokens";

// Layout only: colours come from the theme at render time.
export const surveyStyles = StyleSheet.create({
  container: {
    flex: 1,
  },
  dismissButton: {
    position: "absolute",
    top: SPACING.xxl,
    right: SPACING.xxl,
    zIndex: 10,
  },
  progressContainer: {
    height: 2,
    marginHorizontal: SPACING.xxxl,
    marginTop: 60,
    borderRadius: 2,
    overflow: "hidden",
  },
  progressBar: {
    height: "100%",
    borderRadius: 2,
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    flexGrow: 1,
    justifyContent: "center",
    padding: SPACING.xxxl,
  },
  stepContainer: {
    alignItems: "center",
  },
  thankYouContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: SPACING.xxxl,
  },
  title: {
    fontSize: FONT_SIZES.display,
    fontWeight: "600",
    letterSpacing: -0.5,
    textAlign: "center",
    marginBottom: SPACING.lg,
  },
  description: {
    fontSize: FONT_SIZES.bodyLarge,
    textAlign: "center",
    lineHeight: 23,
    marginBottom: SPACING.xxxl,
  },
  questionHeader: {
    width: "100%",
    marginBottom: SPACING.xxxl,
    gap: SPACING.md,
  },
  questionTitle: {
    fontSize: FONT_SIZES.bodyLarge,
    fontWeight: "600",
    letterSpacing: -0.1,
    textAlign: "center",
  },
  questionDescription: {
    fontSize: FONT_SIZES.small,
    textAlign: "center",
  },
  questionContent: {
    width: "100%",
    marginBottom: SPACING.xxxl,
  },
  actions: {
    flexDirection: "row",
    gap: SPACING.lg,
    width: "100%",
  },
  actionButton: {
    flex: 1,
  },
  scaleContainer: {
    width: "100%",
  },
  scaleLabels: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: SPACING.md,
  },
  scaleButtons: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.xs,
    justifyContent: "center",
  },
  scaleButton: {
    minWidth: 30,
    height: 34,
    paddingHorizontal: SPACING.xs,
    borderRadius: RADII.control,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  scaleButtonText: {
    fontFamily: FONTS.mono,
    fontSize: FONT_SIZES.caption,
    fontWeight: "500",
  },
  starsRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: SPACING.sm,
  },
  ratingTile: {
    width: 44,
    height: 44,
    borderRadius: RADII.input,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  choicesContainer: {
    width: "100%",
    gap: SPACING.md,
  },
  choiceButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.lg,
    borderRadius: RADII.input,
    borderWidth: 1,
  },
  choiceIndicator: {
    width: 18,
    height: 18,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
    marginRight: SPACING.lg,
  },
  radio: {
    borderRadius: RADII.pill,
  },
  radioDot: {
    width: 8,
    height: 8,
    borderRadius: RADII.pill,
  },
  checkbox: {
    borderRadius: 5,
  },
  choiceText: {
    flex: 1,
    fontSize: FONT_SIZES.body,
  },
  textContainer: {
    width: "100%",
  },
  textInputMultiline: {
    height: 100,
    textAlignVertical: "top",
  },
  charCount: {
    textAlign: "right",
    marginTop: SPACING.xs,
  },
});
