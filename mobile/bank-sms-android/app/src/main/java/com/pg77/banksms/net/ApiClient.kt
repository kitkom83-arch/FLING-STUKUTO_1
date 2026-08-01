package com.pg77.banksms.net

import com.pg77.banksms.BuildConfig
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.security.SecureRandom
import java.time.Instant
import java.util.Locale

/**
 * Thin HTTP client for the bank-SMS backend. Uses HttpURLConnection to keep the
 * dependency surface tiny. Every signed request carries X-Timestamp / X-Nonce /
 * X-Signature headers matching the server's hmacAuth middleware.
 */
class ApiClient(private val baseUrl: String = BuildConfig.BASE_URL) {

    data class Response(val code: Int, val body: String)

    /** Enroll (unsigned) — returns { deviceId, secret, enrollmentCode }. */
    fun enroll(deviceName: String, appVersion: String): Response {
        val payload = JSONObject()
            .put("deviceName", deviceName)
            .put("appVersion", appVersion)
            .toString()
        return post("/bank-sms/devices/enroll", payload, null)
    }

    /** Heartbeat (signed). */
    fun heartbeat(deviceId: String, secret: String): Response {
        val payload = JSONObject().put("deviceId", deviceId).toString()
        return post("/bank-sms/devices/heartbeat", payload, secret)
    }

    /**
     * Post one parsed SMS event (signed). idempotencyKey lets the server replay
     * the stored response instead of double-processing on retry.
     */
    fun postEvent(rawJson: String, secret: String, idempotencyKey: String?): Response {
        val extra = idempotencyKey?.let { mapOf("X-Idempotency-Key" to it) } ?: emptyMap()
        return post("/bank-sms/events", rawJson, secret, extra)
    }

    private fun post(
        path: String,
        rawBody: String,
        secret: String?,
        extraHeaders: Map<String, String> = emptyMap()
    ): Response {
        val url = URL(baseUrl.trimEnd('/') + path)
        val conn = url.openConnection() as HttpURLConnection
        try {
            conn.requestMethod = "POST"
            conn.connectTimeout = 15_000
            conn.readTimeout = 20_000
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/json")
            conn.setRequestProperty("X-Site-Code", BuildConfig.SITE_CODE)

            if (secret != null) {
                val timestamp = Instant.now().toString()
                val nonce = newNonce()
                val signature = HmacSigner.sign(secret, timestamp, nonce, rawBody)
                conn.setRequestProperty("X-Timestamp", timestamp)
                conn.setRequestProperty("X-Nonce", nonce)
                conn.setRequestProperty("X-Signature", signature)
            }
            extraHeaders.forEach { (k, v) -> conn.setRequestProperty(k, v) }

            conn.outputStream.use { it.write(rawBody.toByteArray(Charsets.UTF_8)) }

            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val body = stream?.bufferedReader()?.use { it.readText() } ?: ""
            return Response(code, body)
        } finally {
            conn.disconnect()
        }
    }

    private fun newNonce(): String {
        val bytes = ByteArray(12)
        SecureRandom().nextBytes(bytes)
        val sb = StringBuilder()
        for (b in bytes) sb.append(String.format(Locale.US, "%02x", b))
        return sb.toString()
    }
}
