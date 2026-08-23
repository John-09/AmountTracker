package com.amounttracker.transactionlistener

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import java.util.concurrent.Executors

class AmountTrackerNotificationListenerService : NotificationListenerService() {
  private val queueExecutor = Executors.newSingleThreadExecutor()
  private val queueStore by lazy { NotificationQueueStore(applicationContext) }

  override fun onNotificationPosted(statusBarNotification: StatusBarNotification?) {
    val posted = statusBarNotification ?: return
    val packageName = posted.packageName ?: return
    if (packageName == applicationContext.packageName) return

    val extras = posted.notification?.extras ?: return
    val title = extras.getCharSequence(Notification.EXTRA_TITLE).bounded()
    val text = extras.getCharSequence(Notification.EXTRA_TEXT).bounded()
    val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT).bounded()
      ?: extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)
        ?.joinToString(" ") { it.toString() }
        .bounded()
    val combined = listOfNotNull(title, text, bigText).joinToString(" ")
    if (!NotificationSafetyFilter.shouldQueue(packageName, combined)) return

    val postedAt = posted.postTime.takeIf { it > 0 } ?: System.currentTimeMillis()
    val receivedAt = System.currentTimeMillis()
    val notificationKey = posted.key.bounded()
    val fingerprint = NotificationSafetyFilter.fingerprint(
      packageName,
      title,
      text,
      bigText,
      notificationKey,
      postedAt
    )
    queueExecutor.execute {
      runCatching {
        queueStore.enqueue(
          QueuedNotification(
            id = 0,
            packageName = packageName,
            title = title,
            text = text,
            bigText = bigText,
            postedAt = postedAt,
            notificationKey = notificationKey,
            receivedAt = receivedAt,
            rawFingerprint = fingerprint
          )
        )
      }
    }
  }

  override fun onDestroy() {
    queueExecutor.shutdown()
    queueStore.close()
    super.onDestroy()
  }

  private fun CharSequence?.bounded(): String? = this
    ?.toString()
    ?.trim()
    ?.take(MAX_FIELD_LENGTH)
    ?.takeIf(String::isNotEmpty)

  companion object {
    private const val MAX_FIELD_LENGTH = 500
  }
}
