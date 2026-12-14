import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

// Backend address and workspace of the example, never committed: set them in
// local.properties (answel.convexUrl=..., answel.workspaceId=...) or as Gradle properties.
val localProperties = Properties().apply {
    val file = rootProject.file("local.properties")
    if (file.exists()) file.inputStream().use { load(it) }
}

fun exampleSetting(name: String): String =
    (providers.gradleProperty(name).orNull ?: localProperties.getProperty(name) ?: "")
        .replace("\\", "\\\\")
        .replace("\"", "\\\"")

android {
    namespace = "com.answel.sdk.example"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.answel.sdk.example"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
        manifestPlaceholders["mainActivityExported"] = "true"

        buildConfigField("String", "ANSWEL_CONVEX_URL", "\"${exampleSetting("answel.convexUrl")}\"")
        buildConfigField("String", "ANSWEL_WORKSPACE_ID", "\"${exampleSetting("answel.workspaceId")}\"")

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_1_8
        targetCompatibility = JavaVersion.VERSION_1_8
    }

    kotlinOptions {
        jvmTarget = "1.8"
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }
}

dependencies {
    // Source module by default; the artifact published to Maven local with -Panswel.sdkFromMavenLocal=true,
    // to check the SDK as an app installs it.
    if (providers.gradleProperty("answel.sdkFromMavenLocal").orNull == "true") {
        val version = providers.gradleProperty("VERSION_NAME").get()
        val artifact = providers.gradleProperty("POM_ARTIFACT_ID").get()
        implementation("com.answel:$artifact:$version")
    } else {
        implementation(project(":sdk"))
    }
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.ui)
    implementation(libs.androidx.ui.graphics)
    implementation(libs.androidx.ui.tooling.preview)
    implementation(libs.androidx.material3)

    testImplementation(libs.junit)
    androidTestImplementation(libs.androidx.junit)
    androidTestImplementation(libs.androidx.espresso.core)
    debugImplementation(libs.androidx.ui.tooling)
}
