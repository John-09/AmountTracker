package com.amounttracker.transactionlistener

import java.security.MessageDigest
import java.util.Locale

object NotificationSafetyFilter {
  val supportedPackages = setOf(
    "com.google.android.apps.nbu.paisa.user",
    "com.phonepe.app",
    "net.one97.paytm",
    "in.org.npci.upiapp",
    "com.snapwork.hdfc",
    "com.sbi.lotusintouch",
    "com.csam.icici.bank.imobile",
    "com.axis.mobile",
    "com.msf.kbank.mobile",
    "com.google.android.apps.messaging",
    "com.samsung.android.messaging"
  )

  private val otpPattern = Regex(
    "\\b(otp|one[ -]?time password|verification code|security code)\\b",
    RegexOption.IGNORE_CASE
  )
  private val amountPattern = Regex(
    "(₹\\s*\\d|\\brs\\.?\\s*\\d|\\binr\\s*\\d)",
    RegexOption.IGNORE_CASE
  )
  private val transactionPattern = Regex(
    "\\b(paid|sent|debited|spent|purchase|payment|transferred|credited|received|refund|upi|imps|neft|rtgs)\\b",
    RegexOption.IGNORE_CASE
  )

  fun shouldQueue(packageName: String, combinedText: String): Boolean {
    if (packageName !in supportedPackages) return false
    if (otpPattern.containsMatchIn(combinedText)) return false
    return amountPattern.containsMatchIn(combinedText) && transactionPattern.containsMatchIn(combinedText)
  }

  fun fingerprint(
    packageName: String,
    title: String?,
    text: String?,
    bigText: String?,
    notificationKey: String?,
    postedAt: Long
  ): String {
    val bucket = postedAt / 15_000L
    val material = listOf(
      packageName,
      normalize(title),
      normalize(text),
      normalize(bigText),
      notificationKey.orEmpty(),
      bucket.toString()
    ).joinToString("|")
    return MessageDigest.getInstance("SHA-256")
      .digest(material.toByteArray(Charsets.UTF_8))
      .joinToString("") { "%02x".format(it) }
  }

  private fun normalize(value: String?): String = value
    .orEmpty()
    .lowercase(Locale.ROOT)
    .replace(Regex("\\s+"), " ")
    .trim()
}
