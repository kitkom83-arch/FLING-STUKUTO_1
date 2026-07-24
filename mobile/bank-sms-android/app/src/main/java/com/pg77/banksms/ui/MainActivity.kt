package com.pg77.banksms.ui

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import com.pg77.banksms.BuildConfig
import com.pg77.banksms.data.SecureStore
import com.pg77.banksms.databinding.ActivityMainBinding
import com.pg77.banksms.net.ApiClient
import com.pg77.banksms.work.CollectorService
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

/**
 * Operator screen: request SMS/notification permissions, enroll the device
 * (stores the returned HMAC secret in the Keystore-backed SecureStore), map each
 * bank to its admin-provisioned bankAccountId, and start the collector service.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBinding
    private lateinit var store: SecureStore
    private val api = ApiClient()

    private val requestPermissions =
        registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
            refreshStatus()
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)
        store = SecureStore(this)

        binding.baseUrl.text = getString(
            com.pg77.banksms.R.string.backend_label, BuildConfig.BASE_URL
        )

        binding.btnPermissions.setOnClickListener { requestNeededPermissions() }
        binding.btnEnroll.setOnClickListener { enroll() }
        binding.btnSaveAccounts.setOnClickListener { saveAccounts() }
        binding.btnStart.setOnClickListener {
            CollectorService.start(this)
            Toast.makeText(this, "Collector started", Toast.LENGTH_SHORT).show()
        }

        // Prefill existing mappings.
        binding.kbankAccount.setText(store.accountId("KBANK") ?: "")
        binding.scbAccount.setText(store.accountId("SCB") ?: "")
        refreshStatus()
    }

    private fun requestNeededPermissions() {
        val perms = mutableListOf(
            Manifest.permission.RECEIVE_SMS,
            Manifest.permission.READ_SMS
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            perms.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        requestPermissions.launch(perms.toTypedArray())
    }

    private fun enroll() {
        lifecycleScope.launch {
            val result = withContext(Dispatchers.IO) {
                runCatching {
                    val resp = api.enroll(
                        deviceName = Build.MODEL ?: "android-device",
                        appVersion = BuildConfig.VERSION_NAME
                    )
                    if (resp.code !in 200..299) error("HTTP ${resp.code}: ${resp.body}")
                    val data = JSONObject(resp.body).getJSONObject("data")
                    store.deviceId = data.getString("deviceId")
                    store.secret = data.getString("secret")
                    data.optString("enrollmentCode", "")
                }
            }
            result.onSuccess { code ->
                Toast.makeText(
                    this@MainActivity,
                    "Enrolled. Code: $code",
                    Toast.LENGTH_LONG
                ).show()
                refreshStatus()
            }.onFailure {
                Toast.makeText(this@MainActivity, "Enroll failed: ${it.message}", Toast.LENGTH_LONG).show()
            }
        }
    }

    private fun saveAccounts() {
        store.setAccountId("KBANK", binding.kbankAccount.text.toString().trim())
        store.setAccountId("SCB", binding.scbAccount.text.toString().trim())
        Toast.makeText(this, "Account mapping saved", Toast.LENGTH_SHORT).show()
    }

    private fun refreshStatus() {
        val smsGranted = ContextCompat.checkSelfPermission(
            this, Manifest.permission.RECEIVE_SMS
        ) == PackageManager.PERMISSION_GRANTED
        binding.status.text = buildString {
            append("SMS permission: ").append(if (smsGranted) "granted" else "missing").append('\n')
            append("Enrolled: ").append(if (store.isEnrolled) "yes" else "no").append('\n')
            append("Device: ").append(store.deviceId ?: "-")
        }
    }
}
