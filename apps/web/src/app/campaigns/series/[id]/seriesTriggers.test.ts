import { describe, expect, it } from "vitest";
import {
  changeTriggerSource,
  createTriggerDraft,
  describeRuleProblems,
  describeTrigger,
  toBuilderRule,
  toEntryTriggers,
  toTriggerDrafts,
  validateTriggerDrafts,
  type TriggerDraft,
} from "./seriesTriggers";

function draft(patch: Partial<TriggerDraft>): TriggerDraft {
  return { ...createTriggerDraft(patch.source), ...patch };
}

describe("series entry triggers", () => {
  it("round-trips stored triggers through the editor drafts", () => {
    const stored = [
      { source: "event" as const, eventName: "trial_started" },
      { source: "auto_event" as const },
      { source: "visitor_attribute_changed" as const, attributeKey: "plan", toValue: "pro" },
      {
        source: "visitor_state_changed" as const,
        attributeKey: "email",
        fromValue: "a@example.com",
        toValue: "b@example.com",
      },
    ];
    expect(toEntryTriggers(toTriggerDrafts(stored))).toEqual(stored);
  });

  it("trims texts and leaves empty fields out", () => {
    expect(
      toEntryTriggers([
        draft({ source: "event", eventName: "  signed_up " }),
        draft({
          source: "visitor_attribute_changed",
          attributeKey: " plan ",
          fromValue: " ",
          toValue: "pro ",
        }),
      ])
    ).toEqual([
      { source: "event", eventName: "signed_up" },
      { source: "visitor_attribute_changed", attributeKey: "plan", toValue: "pro" },
    ]);
  });

  it("starts a contact field trigger on the e-mail and clears fields when the kind changes", () => {
    const attribute = draft({
      source: "visitor_attribute_changed",
      attributeKey: "plan",
      toValue: "pro",
    });
    const changed = changeTriggerSource(attribute, "visitor_state_changed");
    expect(changed).toMatchObject({ id: attribute.id, attributeKey: "email", toValue: "" });
  });

  it("accepts an event trigger without name, meaning any event", () => {
    expect(validateTriggerDrafts([draft({ source: "event" })])).toEqual({});
    expect(describeTrigger({ source: "event" })).toBe("any custom event is tracked");
  });

  it("refuses triggers the backend can never match", () => {
    const missingAttribute = draft({ source: "visitor_attribute_changed", attributeKey: "  " });
    const unknownField = draft({ source: "visitor_state_changed", attributeKey: "phone" });
    const sameValues = draft({
      source: "visitor_attribute_changed",
      attributeKey: "plan",
      fromValue: "pro",
      toValue: "pro",
    });
    const tooLong = draft({ source: "event", eventName: "x".repeat(201) });
    const errors = validateTriggerDrafts([missingAttribute, unknownField, sameValues, tooLong]);
    expect(errors[missingAttribute.id]).toBe("Enter the custom attribute that must change.");
    expect(errors[unknownField.id]).toBe("Choose the contact field that must change.");
    expect(errors[sameValues.id]).toMatch(/same/);
    expect(errors[tooLong.id]).toMatch(/200 characters/);
  });

  it("flags a duplicate trigger", () => {
    const first = draft({ source: "event", eventName: "paid" });
    const second = draft({ source: "event", eventName: " paid" });
    expect(validateTriggerDrafts([first, second])).toEqual({
      [second.id]: "Same trigger as trigger 1.",
    });
  });

  it("describes attribute changes", () => {
    expect(
      describeTrigger({
        source: "visitor_attribute_changed",
        attributeKey: "plan",
        fromValue: "free",
        toValue: "pro",
      })
    ).toBe('"plan" changes from "free" to "pro"');
    expect(
      describeTrigger({ source: "visitor_state_changed", attributeKey: "externalUserId" })
    ).toBe("User ID changes");
    expect(describeTrigger({ source: "auto_event", eventName: "session_start" })).toBe(
      "session start happens"
    );
  });
});

describe("series rules in the rule builder", () => {
  it("shows a single saved condition as a group of one", () => {
    const condition = {
      type: "condition" as const,
      property: { source: "system" as const, key: "email" },
      operator: "is_set" as const,
    };
    expect(toBuilderRule(condition)).toEqual({
      type: "group",
      operator: "and",
      conditions: [condition],
    });
    expect(toBuilderRule(undefined)).toBeNull();
    expect(toBuilderRule({ segmentId: "seg_1" })).toEqual({ segmentId: "seg_1" });
  });

  it("lists incomplete conditions", () => {
    expect(
      describeRuleProblems(
        {
          type: "group",
          operator: "and",
          conditions: [
            { type: "condition", property: { source: "custom", key: "" }, operator: "is_set" },
            {
              type: "condition",
              property: { source: "system", key: "email" },
              operator: "equals",
              value: "",
            },
            {
              type: "group",
              operator: "or",
              conditions: [
                {
                  type: "condition",
                  property: { source: "event", key: "event", eventFilter: { name: "" } },
                  operator: "is_set",
                },
              ],
            },
          ],
        },
        "Exit rules"
      )
    ).toEqual([
      "Exit rules: a custom attribute condition has no attribute name.",
      "Exit rules: a condition has no value.",
      "Exit rules: an event condition has no event selected.",
    ]);
    expect(describeRuleProblems(null, "Goal")).toEqual([]);
    expect(describeRuleProblems({ segmentId: "seg_1" } as never, "Goal")).toEqual([]);
  });
});
