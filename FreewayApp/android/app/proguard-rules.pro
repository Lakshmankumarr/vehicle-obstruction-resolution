# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# react-native-reanimated
-keep class com.swmansion.reanimated.** { *; }
-keep class com.facebook.react.turbomodule.** { *; }

# Agora RTC
-keep class io.agora.** { *; }
-dontwarn io.agora.**

# Notifee
-keep class app.notifee.** { *; }
-dontwarn app.notifee.**

# Firebase & Google Play Services (required for FCM push notifications)
-keep class com.google.firebase.** { *; }
-dontwarn com.google.firebase.**
-keep class com.google.android.gms.** { *; }
-dontwarn com.google.android.gms.**

# Gson (required for JSON serialization/deserialization in Firebase)
-keep class com.google.gson.** { *; }
-dontwarn com.google.gson.**

# Keep native JNI methods for all libraries
-keepclasseswithmembernames class * {
    native <methods>;
}

# AndroidX Room/WorkManager (existing keep rules)
-keep class androidx.room.** { *; }
-keep class androidx.work.** { *; }
-keep class androidx.startup.** { *; }

# Add any project specific keep options here:
# React Native Firebase (CRITICAL: prevents R8 from stripping messaging & firestore JNI classes)
-keep class io.invertase.firebase.** { *; }
-dontwarn io.invertase.firebase.**

# Agora RTC v4 full JNI & callback preservation
-keep class io.agora.rtc2.** { *; }
-keep class io.agora.base.** { *; }
-dontwarn io.agora.rtc2.**
-dontwarn io.agora.base.**
