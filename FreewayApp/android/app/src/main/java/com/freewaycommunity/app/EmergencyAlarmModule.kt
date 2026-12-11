package com.freewaycommunity.app

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.Log
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

class EmergencyAlarmModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "EmergencyAlarm"

  @ReactMethod
  fun playAlarm(durationMs: Int) {
    Log.i("EmergencyAlarm", "JS called playAlarm(durationMs=$durationMs)")
    Companion.play(reactContext.applicationContext, if (durationMs > 0) durationMs.toLong().coerceAtMost(3000L) else 2500L)
  }

  @ReactMethod
  fun stopAlarm() {
    Log.i("EmergencyAlarm", "JS called stopAlarm()")
    Companion.stop()
  }

  companion object {
    private const val TAG = "EmergencyAlarm"
    @Volatile
    private var mediaPlayer: MediaPlayer? = null
    @Volatile
    private var vibrator: Vibrator? = null
    private val handler = Handler(Looper.getMainLooper())
    private val stopRunnable = Runnable { stop() }

    @Synchronized
    fun play(context: Context, durationMs: Long = 2500L) {
      stop()
      val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
      try {
        audioManager?.let { am ->
          val current = am.getStreamVolume(AudioManager.STREAM_ALARM)
          val max = am.getStreamMaxVolume(AudioManager.STREAM_ALARM)
          Log.i(TAG, "STREAM_ALARM volume before: $current / $max, ringerMode=${am.ringerMode}")
          if (current == 0 && max > 0) {
            am.setStreamVolume(AudioManager.STREAM_ALARM, (max * 0.8).toInt().coerceAtLeast(1), 0)
          }
        }
      } catch (e: Exception) {
        Log.w(TAG, "setStreamVolume skipped (DND policy): ${e.message}")
      }

      val alarmAttrs = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_ALARM)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build()

      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          val focusReq = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
            .setAudioAttributes(alarmAttrs)
            .build()
          audioManager?.requestAudioFocus(focusReq)
        }
      } catch (e: Exception) {
        Log.w(TAG, "requestAudioFocus skipped: ${e.message}")
      }

      try {
        val afd = context.resources.openRawResourceFd(R.raw.ringtone)
        val player = MediaPlayer().apply {
          setAudioAttributes(alarmAttrs)
          setDataSource(afd.fileDescriptor, afd.startOffset, afd.length)
          afd.close()
          isLooping = true
          setVolume(1.0f, 1.0f)
          prepare()
          start()
        }
        mediaPlayer = player
        Log.i(TAG, "Started R.raw.ringtone on USAGE_ALARM (isPlaying=${player.isPlaying})")
      } catch (e: Exception) {
        Log.e(TAG, "Failed R.raw.ringtone, falling back to system alarm URI: ${e.message}", e)
        try {
          val fallbackUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
            ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
          val fallbackPlayer = MediaPlayer().apply {
            setAudioAttributes(alarmAttrs)
            setDataSource(context, fallbackUri)
            isLooping = true
            setVolume(1.0f, 1.0f)
            prepare()
            start()
          }
          mediaPlayer = fallbackPlayer
          Log.i(TAG, "Started system alarm fallback on USAGE_ALARM")
        } catch (e2: Exception) {
          Log.e(TAG, "Fallback alarm also failed: ${e2.message}", e2)
        }
      }

      // Also start strong alarm vibration pattern
      try {
        val vib = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
          (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
        } else {
          @Suppress("DEPRECATION")
          context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        }
        vibrator = vib
        val pattern = longArrayOf(0, 600, 300, 600, 300)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          vib?.vibrate(VibrationEffect.createWaveform(pattern, 0), alarmAttrs)
        } else {
          @Suppress("DEPRECATION")
          vib?.vibrate(pattern, 0)
        }
      } catch (e: Exception) {
        Log.w(TAG, "Vibration skipped: ${e.message}")
      }

      handler.removeCallbacks(stopRunnable)
      handler.postDelayed(stopRunnable, durationMs)
    }

    @Synchronized
    fun stop() {
      handler.removeCallbacks(stopRunnable)
      try {
        mediaPlayer?.let {
          if (it.isPlaying) it.stop()
          it.release()
        }
      } catch (_: Exception) {
      } finally {
        mediaPlayer = null
      }
      try {
        vibrator?.cancel()
      } catch (_: Exception) {
      } finally {
        vibrator = null
      }
    }
  }
}

class EmergencyAlarmPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(EmergencyAlarmModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}