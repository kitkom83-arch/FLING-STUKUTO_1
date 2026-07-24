package com.pg77.banksms.net

import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Produces the exact same signature the backend verifies (src/utils/crypto.js):
 *   signature = HMAC_SHA256(secret, "<timestamp>.<nonce>.<rawBody>")  (lowercase hex)
 *
 * The signature MUST be computed over the exact request-body bytes that are
 * transmitted, so callers sign the already-serialised JSON string and send that
 * same string as the body (never re-serialise it).
 */
object HmacSigner {

    fun sign(secret: String, timestamp: String, nonce: String, rawBody: String): String {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(secret.toByteArray(Charsets.UTF_8), "HmacSHA256"))
        val payload = "$timestamp.$nonce.$rawBody"
        return mac.doFinal(payload.toByteArray(Charsets.UTF_8)).toHex()
    }

    private fun ByteArray.toHex(): String {
        val sb = StringBuilder(size * 2)
        for (b in this) sb.append("%02x".format(b))
        return sb.toString()
    }
}
