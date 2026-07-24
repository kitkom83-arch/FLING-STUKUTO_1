package com.pg77.banksms.work

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.pg77.banksms.data.AppDatabase
import com.pg77.banksms.data.SecureStore
import com.pg77.banksms.data.SmsQueueItem
import com.pg77.banksms.net.ApiClient
import org.json.JSONObject
import java.time.Instant

/**
 * Drains the SMS outbox to the backend. Runs under WorkManager so it survives
 * process death and gets automatic exponential backoff on failure. Uploads are
 * idempotent (X-Idempotency-Key + server-side (deviceId, bodyHash) dedupe), so a
 * retried item is never double-credited.
 */
class UploadWorker(context: Context, params: WorkerParameters) :
    CoroutineWorker(context, params) {

    private val store = SecureStore(applicationContext)
    private val api = ApiClient()

    override suspend fun doWork(): Result {
        val deviceId = store.deviceId
        val secret = store.secret
        if (deviceId.isNullOrBlank() || secret.isNullOrBlank()) {
            return Result.success() // not enrolled yet; nothing to do
        }

        val dao = AppDatabase.get(applicationContext).smsQueueDao()
        val batch = dao.pending()
        if (batch.isEmpty()) return Result.success()

        var retryable = false
        for (item in batch) {
            val accountId = store.accountId(item.bankCode)
            if (accountId.isNullOrBlank()) {
                // No admin mapping for this bank yet — leave it pending.
                retryable = true
                continue
            }

            val rawJson = buildEventJson(deviceId, accountId, item)
            val resp = try {
                api.postEvent(rawJson, secret, item.idempotencyKey)
            } catch (e: Exception) {
                retryable = true
                continue
            }

            when {
                // 2xx = accepted, 409 = duplicate (already stored) -> treat as done.
                resp.code in 200..299 || resp.code == 409 ->
                    dao.updateStatus(item.id, SmsQueueItem.STATUS_SENT)
                // 4xx (except 409) = permanent client error -> stop retrying this item.
                resp.code in 400..499 ->
                    dao.updateStatus(item.id, SmsQueueItem.STATUS_FAILED)
                // 5xx / network -> retry later.
                else -> retryable = true
            }
        }

        return if (retryable) Result.retry() else Result.success()
    }

    private fun buildEventJson(deviceId: String, accountId: String, item: SmsQueueItem): String {
        // Field order is irrelevant for HMAC because we sign this exact string
        // and send the same bytes as the body.
        return JSONObject()
            .put("deviceId", deviceId)
            .put("bankAccountId", accountId)
            .put("bankCode", item.bankCode)
            .put("sender", item.sender)
            .put("receivedAtDevice", Instant.ofEpochMilli(item.receivedAt).toString())
            .put("smsTimestamp", Instant.ofEpochMilli(item.smsTimestamp).toString())
            .put("currency", "THB")
            .put("body", item.body)
            .toString()
    }
}
