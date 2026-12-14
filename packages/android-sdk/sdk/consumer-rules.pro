# Keep public API
-keep class com.answel.sdk.Answel { *; }
-keep class com.answel.sdk.AnswelConfig { *; }
-keep class com.answel.sdk.AnswelUser { *; }
-keep class com.answel.sdk.AnswelTheme { *; }
-keep class com.answel.sdk.ui.compose.** { *; }
-keep class com.answel.sdk.ui.views.** { *; }

# Firebase Messaging is optional (compileOnly): apps without it must still minify.
-dontwarn com.google.firebase.messaging.**

# Tink (used by androidx.security:security-crypto) references compile-time-only annotations.
-dontwarn com.google.errorprone.annotations.**
