package com.pg77.banksms.data

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

/**
 * Stores the device id + HMAC secret and the bankCode -> bankAccountId mapping.
 * Backed by EncryptedSharedPreferences (AES256) whose master key lives in the
 * hardware-backed Android Keystore, so the signing secret never sits in plain
 * text on disk (design section on device key protection).
 */
class SecureStore(context: Context) {

    private val prefs by lazy {
        val masterKey = MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        EncryptedSharedPreferences.create(
            context,
            "bank_sms_secure",
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
    }

    var deviceId: String?
        get() = prefs.getString(KEY_DEVICE_ID, null)
        set(value) = prefs.edit().putString(KEY_DEVICE_ID, value).apply()

    var secret: String?
        get() = prefs.getString(KEY_SECRET, null)
        set(value) = prefs.edit().putString(KEY_SECRET, value).apply()

    val isEnrolled: Boolean
        get() = !deviceId.isNullOrBlank() && !secret.isNullOrBlank()

    /** Map a bankCode (KBANK/SCB) to the admin-provisioned bankAccountId. */
    fun setAccountId(bankCode: String, bankAccountId: String) {
        prefs.edit().putString(accountKey(bankCode), bankAccountId).apply()
    }

    fun accountId(bankCode: String): String? =
        prefs.getString(accountKey(bankCode), null)

    fun clear() = prefs.edit().clear().apply()

    private fun accountKey(bankCode: String) = "$KEY_ACCOUNT_PREFIX${bankCode.uppercase()}"

    companion object {
        private const val KEY_DEVICE_ID = "device_id"
        private const val KEY_SECRET = "secret"
        private const val KEY_ACCOUNT_PREFIX = "account_"
    }
}
