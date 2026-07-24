package com.pg77.banksms.sms

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import com.pg77.banksms.data.AppDatabase
import com.pg77.banksms.data.SmsQueueItem
import com.pg77.banksms.work.UploadScheduler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import java.util.UUID

/**
 * Receives SMS_RECEIVED broadcasts, keeps only KBANK/SCB credit notices, writes
 * them to the durable outbox, then asks WorkManager to flush. We do minimal work
 * here (goAsync + short-lived scope) because broadcast receivers must return fast.
 */
class SmsReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return

        val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent) ?: return
        if (messages.isEmpty()) return

        // Multipart SMS arrive as several PDUs from the same sender — join bodies.
        val sender = messages.first().originatingAddress ?: ""
        val body = messages.joinToString(separator = "") { it.messageBody ?: "" }
        val smsTimestamp = messages.first().timestampMillis

        val classified = SmsParser.classify(sender, body) ?: return
        if (!classified.isCredit) return

        val pending = goAsync()
        val dao = AppDatabase.get(context).smsQueueDao()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                dao.insert(
                    SmsQueueItem(
                        bankCode = classified.bankCode,
                        sender = sender,
                        body = body,
                        smsTimestamp = smsTimestamp,
                        receivedAt = System.currentTimeMillis(),
                        idempotencyKey = UUID.randomUUID().toString()
                    )
                )
                UploadScheduler.enqueue(context)
            } finally {
                pending.finish()
            }
        }
    }
}
