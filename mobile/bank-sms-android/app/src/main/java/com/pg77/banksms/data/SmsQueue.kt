package com.pg77.banksms.data

import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import android.content.Context

/**
 * Durable outbox: every candidate SMS is written here first, then uploaded by
 * WorkManager. This guarantees at-least-once delivery even if the network is
 * down or the app is killed — the server dedupes via (deviceId, bodyHash) and
 * the X-Idempotency-Key, so retries are safe.
 */
@Entity(tableName = "sms_queue")
data class SmsQueueItem(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val bankCode: String,
    val sender: String,
    val body: String,
    val smsTimestamp: Long,
    val receivedAt: Long,
    val idempotencyKey: String,
    val status: String = STATUS_PENDING,
    val attempts: Int = 0
) {
    companion object {
        const val STATUS_PENDING = "PENDING"
        const val STATUS_SENT = "SENT"
        const val STATUS_FAILED = "FAILED"
    }
}

@Dao
interface SmsQueueDao {
    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insert(item: SmsQueueItem): Long

    @Query("SELECT * FROM sms_queue WHERE status = :status ORDER BY id ASC LIMIT :limit")
    suspend fun pending(status: String = SmsQueueItem.STATUS_PENDING, limit: Int = 20): List<SmsQueueItem>

    @Query("UPDATE sms_queue SET status = :status, attempts = attempts + 1 WHERE id = :id")
    suspend fun updateStatus(id: Long, status: String)

    @Query("SELECT COUNT(*) FROM sms_queue WHERE status = :status")
    suspend fun countByStatus(status: String = SmsQueueItem.STATUS_PENDING): Int
}

@Database(entities = [SmsQueueItem::class], version = 1, exportSchema = false)
abstract class AppDatabase : RoomDatabase() {
    abstract fun smsQueueDao(): SmsQueueDao

    companion object {
        @Volatile private var instance: AppDatabase? = null

        fun get(context: Context): AppDatabase =
            instance ?: synchronized(this) {
                instance ?: Room.databaseBuilder(
                    context.applicationContext,
                    AppDatabase::class.java,
                    "bank_sms.db"
                ).build().also { instance = it }
            }
    }
}
