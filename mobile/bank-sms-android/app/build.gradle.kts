plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("com.google.devtools.ksp")
}

android {
    namespace = "com.pg77.banksms"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.pg77.banksms"
        minSdk = 26
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"

        // Backend base URL. Override per build with -PbaseUrl=... if needed.
        val baseUrl = (project.findProperty("baseUrl") as String?)
            ?: "http://10.0.2.2:4100"
        buildConfigField("String", "BASE_URL", "\"$baseUrl\"")

        // Site code sent as X-Site-Code header so the backend resolves the tenant.
        val siteCode = (project.findProperty("siteCode") as String?) ?: "PG77"
        buildConfigField("String", "SITE_CODE", "\"$siteCode\"")
    }

    buildFeatures {
        buildConfig = true
        viewBinding = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    // Drop duplicate/licence metadata that trips MergeJavaResource on JDK 21 + AGP 8.5.
    packaging {
        resources {
            excludes += setOf(
                "/META-INF/{AL2.0,LGPL2.1}",
                "/META-INF/*.kotlin_module",
                "/META-INF/DEPENDENCIES",
                "/META-INF/LICENSE*",
                "/META-INF/NOTICE*",
                "/META-INF/versions/**",
                "**/*.kotlin_metadata"
            )
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.constraintlayout:constraintlayout:2.1.4")

    // Lifecycle + coroutines
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.4")

    // WorkManager for reliable background upload with retry/backoff
    implementation("androidx.work:work-runtime-ktx:2.9.1")

    // Room offline queue
    implementation("androidx.room:room-runtime:2.6.1")
    implementation("androidx.room:room-ktx:2.6.1")
    ksp("androidx.room:room-compiler:2.6.1")

    // Encrypted storage for the device HMAC secret (backed by Android Keystore)
    implementation("androidx.security:security-crypto:1.1.0-alpha06")
}
