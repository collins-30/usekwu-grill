import java.util.Base64
import java.util.Properties

plugins {
    id("com.android.application")
    // START: FlutterFire Configuration
    id("com.google.gms.google-services")
    // END: FlutterFire Configuration
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

// Release signing. The keystore and its passwords live OUTSIDE the repo, by default in
// <home>/usekwu-keys/key.properties (or the file named by USEKWU_KEY_PROPERTIES). See README.md.
val keyPropertiesFile = file(
    System.getenv("USEKWU_KEY_PROPERTIES")
        ?: "${System.getProperty("user.home")}/usekwu-keys/key.properties",
)
val hasReleaseKey = keyPropertiesFile.exists()
val keyProperties = Properties().apply {
    if (hasReleaseKey) keyPropertiesFile.reader(Charsets.UTF_8).use { load(it) }
}
if (hasReleaseKey) {
    val missing = listOf("storeFile", "storePassword", "keyAlias", "keyPassword")
        .filter { keyProperties.getProperty(it).isNullOrBlank() }
    if (missing.isNotEmpty()) {
        throw GradleException(
            "$keyPropertiesFile is missing ${missing.joinToString()}. " +
                "Is it saved? See README.md (Android > Signing key).",
        )
    }
}

android {
    namespace = "com.usekwugrill.usekwu_grill"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        // Customer app. The rider app will get its own id (com.usekwugrill.rider) later.
        applicationId = "com.usekwugrill.customer"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        // Uses the version code from pubspec.yaml. When using split APKs, 1000 * ABI_VERSION
        // is added automatically by Flutter. (https://developer.android.com/studio/build/configure-apk-splits#configure-APK-versions)
        // You can force using the value of versionCode by specifying the `-P force-version-code-ignoring-abi=true`
        // flag during build.
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    signingConfigs {
        if (hasReleaseKey) {
            create("release") {
                // Relative paths are resolved next to key.properties
                storeFile = keyPropertiesFile.absoluteFile.parentFile
                    .resolve(keyProperties.getProperty("storeFile"))
                storePassword = keyProperties.getProperty("storePassword")
                keyAlias = keyProperties.getProperty("keyAlias")
                keyPassword = keyProperties.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            if (hasReleaseKey) signingConfig = signingConfigs.getByName("release")
        }
    }
}

// Stop a release build that customers could not use: signed with the wrong key, or pointing at
// the emulator's address (the default) or at plain http, which release builds block.
gradle.taskGraph.whenReady {
    val buildsRelease = allTasks.any {
        it.project == project && it.name in setOf("assembleRelease", "bundleRelease")
    }
    if (buildsRelease) {
        if (!hasReleaseKey) {
            throw GradleException("No signing key: $keyPropertiesFile does not exist. See README.md.")
        }
        // Flutter passes --dart-define values as comma-separated base64 "NAME=value" entries
        val defines = (project.findProperty("dart-defines") as String?).orEmpty()
            .split(",").filter { it.isNotEmpty() }
            .map { String(Base64.getDecoder().decode(it), Charsets.UTF_8) }
        if (defines.none { it.startsWith("API_BASE_URL=https://") }) {
            throw GradleException("Release builds need --dart-define=API_BASE_URL=https://your-api")
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}
