package com.amounttracker.transactionlistener

import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class TransactionNotificationListenerModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  @Suppress("DEPRECATION")
  private fun isFeatureEnabled(): Boolean = try {
    val component = ComponentName(context, AmountTrackerNotificationListenerService::class.java)
    context.packageManager.getServiceInfo(component, PackageManager.GET_META_DATA).enabled
  } catch (_: PackageManager.NameNotFoundException) {
    false
  }

  override fun definition() = ModuleDefinition {
    Name("TransactionNotificationListener")

    Function("isFeatureEnabled") {
      isFeatureEnabled()
    }

    Function("isNotificationAccessEnabled") {
      if (!isFeatureEnabled()) return@Function false
      val enabledListeners = Settings.Secure.getString(
        context.contentResolver,
        "enabled_notification_listeners"
      ).orEmpty()
      enabledListeners.split(':').any { flattened ->
        ComponentName.unflattenFromString(flattened)?.packageName == context.packageName
      }
    }

    Function("openNotificationAccessSettings") {
      val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      context.startActivity(intent)
    }

    AsyncFunction("getPendingNotificationsAsync") { limit: Int ->
      NotificationQueueStore(context).use { store ->
        store.list(limit).map { notification ->
          mapOf(
            "queueId" to notification.id,
            "packageName" to notification.packageName,
            "title" to notification.title,
            "text" to notification.text,
            "bigText" to notification.bigText,
            "postedAt" to notification.postedAt,
            "notificationKey" to notification.notificationKey,
            "receivedAt" to notification.receivedAt,
            "rawFingerprint" to notification.rawFingerprint
          )
        }
      }
    }

    AsyncFunction("acknowledgeNotificationsAsync") { queueIds: List<Int> ->
      NotificationQueueStore(context).use { store -> store.acknowledge(queueIds) }
    }
  }
}
