package com.pg77.banksms.sms

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.pg77.banksms.data.SecureStore
import com.pg77.banksms.work.CollectorService
import com.pg77.banksms.work.UploadScheduler

/**
 * After a reboot, restart the foreground collector and flush any SMS that were
 * queued before shutdown. Only does so if the device has already been enrolled.
 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED) return
        if (!SecureStore(context).isEnrolled) return

        CollectorService.start(context)
        UploadScheduler.enqueue(context)
    }
}
