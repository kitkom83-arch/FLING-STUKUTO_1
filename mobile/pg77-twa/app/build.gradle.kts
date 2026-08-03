plugins {
    id("com.android.application")
}

android {
    namespace = "com.pg77.app"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.pg77.app"
        minSdk = 23
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"

        // ===== TWA configuration (ค่าที่ห่อเว็บ member) =====
        // โฮสต์ของเว็บที่จะเปิดแบบเต็มจอ (ไม่มีแถบ browser)
        manifestPlaceholders["hostName"] = "maha1.duckdns.org"
        manifestPlaceholders["launchUrl"] = "/member/"
        // สีแถบสถานะ / พื้นหลังตอนเปิดแอป (ให้ตรงกับธีมเว็บ)
        manifestPlaceholders["themeColor"] = "#0b0f16"
        manifestPlaceholders["backgroundColor"] = "#0b0f16"
    }

    signingConfigs {
        create("release") {
            // Keystore สำหรับเซ็นแอป (อยู่ที่ราก project: pg77-release.keystore)
            storeFile = rootProject.file("pg77-release.keystore")
            storePassword = "pg77store"
            keyAlias = "pg77"
            keyPassword = "pg77store"
        }
    }

    buildTypes {
        getByName("release") {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("release")
        }
        getByName("debug") {
            // debug ก็เซ็นด้วย release key เพื่อให้ APK ตัวเดียวติดตั้งได้ทุกที่
            signingConfig = signingConfigs.getByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_1_8
        targetCompatibility = JavaVersion.VERSION_1_8
    }

    packaging {
        resources {
            // เลี่ยงไฟล์ META-INF ที่ชนกันจาก dependency (แก้ mergeJavaResource ล้ม)
            excludes += setOf(
                "META-INF/*.kotlin_module",
                "META-INF/AL2.0",
                "META-INF/LGPL2.1",
                "META-INF/DEPENDENCIES",
                "META-INF/LICENSE*",
                "META-INF/NOTICE*",
                "META-INF/versions/**"
            )
        }
    }
}

dependencies {
    // Google TWA helper — เปิด Custom Tab แบบ Trusted (เต็มจอ ไม่มี URL bar)
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.5.0")
    // ธีม AppCompat (ใช้ใน styles.xml)
    implementation("androidx.appcompat:appcompat:1.6.1")
}
