package com.amounttracker.transactionlistener

import org.junit.Assert.assertFalse
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class NotificationSafetyFilterTest {
  @Test
  fun acceptsSupportedFinancialNotification() {
    assertTrue(
      NotificationSafetyFilter.shouldQueue(
        "com.phonepe.app",
        "Paid ₹500 to ABC Store"
      )
    )
  }

  @Test
  fun rejectsUnsupportedPackage() {
    assertFalse(
      NotificationSafetyFilter.shouldQueue(
        "com.social.example",
        "Paid ₹500 to ABC Store"
      )
    )
  }

  @Test
  fun rejectsOtpBeforePersistence() {
    assertFalse(
      NotificationSafetyFilter.shouldQueue(
        "com.google.android.apps.messaging",
        "Your OTP is 123456 for payment of Rs.500"
      )
    )
  }

  @Test
  fun rejectsSupportedButIrrelevantNotification() {
    assertFalse(
      NotificationSafetyFilter.shouldQueue(
        "com.phonepe.app",
        "Welcome back. Your profile is ready."
      )
    )
  }

  @Test
  fun createsStableSourceSpecificFingerprint() {
    val first = NotificationSafetyFilter.fingerprint(
      "com.phonepe.app",
      "Payment successful",
      "Paid ₹500 to ABC Store",
      null,
      "phonepe|42",
      1_000_000L
    )
    val repeated = NotificationSafetyFilter.fingerprint(
      "com.phonepe.app",
      "  PAYMENT SUCCESSFUL ",
      "Paid ₹500   to ABC Store",
      null,
      "phonepe|42",
      1_000_001L
    )
    val otherSource = NotificationSafetyFilter.fingerprint(
      "com.google.android.apps.messaging",
      "Payment successful",
      "Paid ₹500 to ABC Store",
      null,
      "phonepe|42",
      1_000_000L
    )

    assertEquals(first, repeated)
    assertNotEquals(first, otherSource)
  }
}
