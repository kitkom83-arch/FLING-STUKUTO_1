package com.pg77.banksms.sms

/**
 * On-device pre-classifier that mirrors the server parser profiles
 * (src/parser/profiles.js). The server re-parses authoritatively; the phone only
 * needs to (a) decide the SMS is a bank credit notice worth uploading and
 * (b) attach the bankCode. The full raw body is sent so the backend stays the
 * single source of truth for amount/account extraction.
 */
object SmsParser {

    data class Result(
        val bankCode: String,
        val isCredit: Boolean
    )

    private val KBANK_SENDERS = setOf("92219", "KBANK", "KASIKORN")
    private val SCB_SENDERS = setOf("SCB")

    // Credit-notice keywords (Thai + English) shared by KBANK/SCB deposit SMS.
    private val CREDIT_HINTS = listOf(
        "เงินเข้า", "รับโอน", "ได้รับเงิน", "ฝากเงิน",
        "credited", "received", "deposit"
    )

    /** Classify by sender first, then fall back to body keywords. */
    fun classify(sender: String?, body: String?): Result? {
        val s = sender?.trim()?.uppercase() ?: ""
        val b = body ?: ""

        val bankCode = when {
            KBANK_SENDERS.any { s.contains(it) } -> "KBANK"
            SCB_SENDERS.any { s.contains(it) } -> "SCB"
            b.contains("KBANK", true) || b.contains("กสิกร") -> "KBANK"
            b.contains("SCB", true) || b.contains("ไทยพาณิชย์") -> "SCB"
            else -> return null
        }

        val isCredit = CREDIT_HINTS.any { b.contains(it, ignoreCase = true) }
        return Result(bankCode = bankCode, isCredit = isCredit)
    }
}
