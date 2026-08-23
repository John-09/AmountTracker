package com.amounttracker.transactionlistener

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

data class QueuedNotification(
  val id: Long,
  val packageName: String,
  val title: String?,
  val text: String?,
  val bigText: String?,
  val postedAt: Long,
  val notificationKey: String?,
  val receivedAt: Long,
  val rawFingerprint: String
)

class NotificationQueueStore(context: Context) :
  SQLiteOpenHelper(context.applicationContext, DATABASE_NAME, null, DATABASE_VERSION) {

  override fun onConfigure(db: SQLiteDatabase) {
    super.onConfigure(db)
    db.enableWriteAheadLogging()
  }

  override fun onCreate(db: SQLiteDatabase) {
    db.execSQL(
      """
      CREATE TABLE notification_queue (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        package_name TEXT NOT NULL,
        title TEXT,
        body_text TEXT,
        big_text TEXT,
        posted_at INTEGER NOT NULL,
        notification_key TEXT,
        received_at INTEGER NOT NULL,
        raw_fingerprint TEXT NOT NULL UNIQUE
      )
      """.trimIndent()
    )
    db.execSQL("CREATE INDEX idx_notification_queue_received ON notification_queue(received_at ASC)")
  }

  override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit

  fun enqueue(notification: QueuedNotification) {
    val values = ContentValues().apply {
      put("package_name", notification.packageName)
      put("title", notification.title)
      put("body_text", notification.text)
      put("big_text", notification.bigText)
      put("posted_at", notification.postedAt)
      put("notification_key", notification.notificationKey)
      put("received_at", notification.receivedAt)
      put("raw_fingerprint", notification.rawFingerprint)
    }
    writableDatabase.insertWithOnConflict(
      "notification_queue",
      null,
      values,
      SQLiteDatabase.CONFLICT_IGNORE
    )
    writableDatabase.execSQL(
      """
      DELETE FROM notification_queue
      WHERE id NOT IN (
        SELECT id FROM notification_queue ORDER BY received_at DESC LIMIT $MAX_QUEUE_SIZE
      )
      """.trimIndent()
    )
  }

  fun list(limit: Int): List<QueuedNotification> {
    val safeLimit = limit.coerceIn(1, 200)
    return readableDatabase.query(
      "notification_queue",
      null,
      null,
      null,
      null,
      null,
      "received_at ASC",
      safeLimit.toString()
    ).use { cursor ->
      buildList {
        while (cursor.moveToNext()) {
          add(
            QueuedNotification(
              id = cursor.getLong(cursor.getColumnIndexOrThrow("id")),
              packageName = cursor.getString(cursor.getColumnIndexOrThrow("package_name")),
              title = cursor.optionalString("title"),
              text = cursor.optionalString("body_text"),
              bigText = cursor.optionalString("big_text"),
              postedAt = cursor.getLong(cursor.getColumnIndexOrThrow("posted_at")),
              notificationKey = cursor.optionalString("notification_key"),
              receivedAt = cursor.getLong(cursor.getColumnIndexOrThrow("received_at")),
              rawFingerprint = cursor.getString(cursor.getColumnIndexOrThrow("raw_fingerprint"))
            )
          )
        }
      }
    }
  }

  fun acknowledge(ids: List<Int>) {
    if (ids.isEmpty()) return
    val placeholders = ids.joinToString(",") { "?" }
    writableDatabase.delete(
      "notification_queue",
      "id IN ($placeholders)",
      ids.map(Int::toString).toTypedArray()
    )
  }

  private fun android.database.Cursor.optionalString(column: String): String? {
    val index = getColumnIndexOrThrow(column)
    return if (isNull(index)) null else getString(index)
  }

  companion object {
    private const val DATABASE_NAME = "amounttracker-notification-queue.db"
    private const val DATABASE_VERSION = 1
    private const val MAX_QUEUE_SIZE = 500
  }
}
