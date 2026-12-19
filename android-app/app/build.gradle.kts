plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.devtools.ksp")
    id("com.google.dagger.hilt.android")
}
val apiUrl = providers.gradleProperty("spendraApiUrl").orElse("https://busty-expense-tracker-api.vercel.app/").get().trimEnd('/') + "/"
val smsEnabled = providers.gradleProperty("spendraSmsEnabled").orNull?.toBoolean()
val debugSmsEnabled = smsEnabled ?: true
val releaseSmsEnabled = smsEnabled ?: false
android {
    namespace = "com.example.spendra"
    compileSdk { version = release(37) }
    defaultConfig {
        applicationId = "com.example.spendra"
        minSdk = 29
        targetSdk = 35
        versionCode = 1
        versionName = "1.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        buildConfigField("String", "API_URL", "\"$apiUrl\"")
        manifestPlaceholders["cleartext"] = "false"
    }
    buildTypes {
        debug {
            manifestPlaceholders["cleartext"] = "true"
            buildConfigField("boolean", "SMS_ENABLED", debugSmsEnabled.toString())
        }
        release {
            buildConfigField("boolean", "SMS_ENABLED", releaseSmsEnabled.toString())
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures { compose = true; buildConfig = true }
    sourceSets {
        if (debugSmsEnabled) getByName("debug").manifest.srcFile("src/sms/AndroidManifest.xml")
        if (releaseSmsEnabled) getByName("release").manifest.srcFile("src/sms/AndroidManifest.xml")
    }
}
kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}
dependencies {
    implementation(platform("androidx.compose:compose-bom:2025.10.01"))
    implementation("androidx.activity:activity-compose:1.11.0")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-tooling-preview")
    debugImplementation("androidx.compose.ui:ui-tooling")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.9.4")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.9.4")
    implementation("androidx.navigation:navigation-compose:2.9.5")
    implementation("androidx.hilt:hilt-navigation-compose:1.3.0")
    implementation("com.google.dagger:hilt-android:2.61")
    ksp("com.google.dagger:hilt-compiler:2.61")
    implementation("androidx.room:room-runtime:2.8.3")
    implementation("androidx.room:room-ktx:2.8.3")
    ksp("androidx.room:room-compiler:2.8.3")
    implementation("androidx.work:work-runtime-ktx:2.10.5")
    implementation("com.squareup.retrofit2:retrofit:2.11.0")
    implementation("com.squareup.retrofit2:converter-gson:2.11.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    testImplementation("junit:junit:4.13.2")
    androidTestImplementation(platform("androidx.compose:compose-bom:2025.10.01"))
    androidTestImplementation("androidx.compose.ui:ui-test-junit4")
    androidTestImplementation("androidx.test.ext:junit:1.3.0")
    androidTestImplementation("androidx.test:runner:1.7.0")
    androidTestImplementation("androidx.test.espresso:espresso-core:3.8.0-alpha04")
    androidTestImplementation("com.squareup.okhttp3:mockwebserver:4.12.0")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
}

tasks.matching { it.name == "preReleaseBuild" }.configureEach { doFirst { require(apiUrl.startsWith("https://")) { "Set spendraApiUrl to an HTTPS URL for release builds" } } }
