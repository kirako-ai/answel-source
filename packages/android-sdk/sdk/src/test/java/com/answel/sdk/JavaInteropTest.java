package com.answel.sdk;

import org.junit.Test;
import static org.junit.Assert.*;

import java.util.HashMap;
import java.util.Map;

/**
 * Tests to verify Java interoperability with the Kotlin SDK.
 */
public class JavaInteropTest {

    @Test
    public void configWithDefaultsCanBeCreatedFromJava() {
        AnswelConfig config = new AnswelConfig("test-workspace", "https://test.convex.cloud");

        assertNull(config.getLanguage());
        assertFalse(config.getDebug());
    }

    @Test
    public void configCanBeCreatedFromJava() {
        AnswelConfig config = new AnswelConfig(
            "test-workspace",
            "https://test.convex.cloud",
            AnswelTheme.defaults(),
            false
        );

        assertEquals("test-workspace", config.getWorkspaceId());
        assertEquals("https://test.convex.cloud", config.getConvexUrl());
        assertFalse(config.getDebug());
    }

    @Test
    public void userCanBeCreatedFromJava() {
        Map<String, Object> attributes = new HashMap<>();
        attributes.put("plan", "pro");
        attributes.put("signupDate", "2024-01-15");

        AnswelUser user = new AnswelUser(
            "user-123",
            "test@example.com",
            "Test User",
            "Acme Inc",
            attributes
        );

        assertEquals("user-123", user.getUserId());
        assertEquals("test@example.com", user.getEmail());
        assertEquals("Test User", user.getName());
        assertEquals("Acme Inc", user.getCompany());
        assertEquals("pro", user.getCustomAttributes().get("plan"));
    }

    @Test
    public void userWithOnlyUserIdIsValid() {
        AnswelUser user = new AnswelUser(
            "user-123",
            null,
            null,
            null,
            new HashMap<>()
        );

        assertEquals("user-123", user.getUserId());
        assertNull(user.getEmail());
    }

    @Test
    public void userWithOnlyEmailIsValid() {
        AnswelUser user = new AnswelUser(
            null,
            "test@example.com",
            null,
            null,
            new HashMap<>()
        );

        assertNull(user.getUserId());
        assertEquals("test@example.com", user.getEmail());
    }

    @Test
    public void userWithIdentityHashCanBeCreatedFromJava() {
        AnswelUser user = new AnswelUser(
            "user-123",
            null,
            null,
            null,
            new HashMap<>(),
            "hmac-of-user-123"
        );

        assertEquals("hmac-of-user-123", user.getUserHash());
    }

    @Test
    public void configAcceptsLanguageFromJava() {
        AnswelConfig config = new AnswelConfig(
            "test-workspace",
            "https://test.convex.cloud",
            AnswelTheme.defaults(),
            false,
            "fr"
        );

        assertEquals("fr", config.getLanguage());
    }

    @Test
    public void themeCanBeCreatedFromJava() {
        AnswelTheme theme = AnswelTheme.defaults();
        AnswelTheme custom = AnswelTheme.fromHex("#4F46E5");

        assertNotNull(custom);
        assertEquals(16f, theme.getMessageBubbleRadius(), 0.01f);
        // A pill: the radius is clamped to half the button height.
        assertEquals(999f, theme.getButtonRadius(), 0.01f);
        assertEquals(56f, theme.getLauncherSize(), 0.01f);
    }

    @Test
    public void answelSingletonIsAccessible() {
        assertNotNull(Answel.INSTANCE);
        assertFalse(Answel.INSTANCE.isReady());
    }

    @Test
    public void visitorIdIsNullBeforeInit() {
        assertNull(Answel.INSTANCE.getVisitorId());
    }

    @Test
    public void themeReturnsDefaultBeforeInit() {
        AnswelTheme theme = Answel.INSTANCE.getTheme();
        assertNotNull(theme);
    }
}
