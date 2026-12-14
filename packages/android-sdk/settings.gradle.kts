pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
        // -Panswel.sdkFromMavenLocal=true: the example uses the published artifact (see README)
        if (providers.gradleProperty("answel.sdkFromMavenLocal").orNull == "true") mavenLocal()
    }
}

rootProject.name = "answel-android-sdk"
include(":sdk")
include(":example")
