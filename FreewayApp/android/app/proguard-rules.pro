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

# Add any project specific keep options here:

# Preserve AndroidX Room & WorkManager database implementations (fixes WorkDatabase_Impl crash on launch)
-keep class * extends androidx.room.RoomDatabase
-keep @androidx.room.Entity class *
-dontwarn androidx.room.paging.**
-keep class androidx.work.** { *; }
-keep class androidx.startup.** { *; }
-keepclassmembers class * extends androidx.room.RoomDatabase {
<init>(...);
}

# Preserve Agora RTC & Notifee JNI / background workers
-keep class io.agora.** { *; }
-dontwarn io.agora.**
-keep class app.notifee.** { *; }
-dontwarn app.notifee.**
