package app.vercel.yourspendra.data

import androidx.room.*
import android.content.Context
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import kotlinx.coroutines.flow.Flow
import javax.inject.Singleton

@Entity(primaryKeys = ["account", "key"])
data class CacheRow(val account: String, val key: String, val json: String)
@Entity(indices = [Index("account")])
data class Mutation(@PrimaryKey val id: String, val account: String, val kind: String, val target: String,
    val month: String, val payload: String, val order: Long, val error: String? = null)
@Entity(primaryKeys = ["account", "fingerprint"])
data class Candidate(val account: String, val fingerprint: String, val title: String, val amount: Double,
    val date: String, val sender: String, @ColumnInfo(defaultValue = "'mobile_sms'") val source: String = "mobile_sms")
@Entity(primaryKeys = ["account", "fingerprint"])
data class SeenSms(val account: String, val fingerprint: String)
@Entity(primaryKeys = ["account", "provider", "fingerprint"])
data class SeenPayment(val account: String, val provider: String, val fingerprint: String, val createdAt: Long)
@Dao
interface SpendraDao {
    @Query("SELECT * FROM cacheRow WHERE account = :account") fun observeCache(account: String): Flow<List<CacheRow>>
    @Query("SELECT * FROM cacheRow WHERE account = :account AND `key` = :key") suspend fun cache(account: String, key: String): CacheRow?
    @Query("SELECT * FROM cacheRow WHERE account = :account") suspend fun caches(account: String): List<CacheRow>
    @Insert(onConflict = OnConflictStrategy.REPLACE) suspend fun put(row: CacheRow)
    @Query("DELETE FROM cacheRow WHERE account = :account") suspend fun clearCache(account: String)
    @Query("DELETE FROM cacheRow WHERE account = :account AND `key` = :key") suspend fun removeCache(account: String, key: String)
    @Query("SELECT * FROM mutation WHERE account = :account ORDER BY `order`, id") suspend fun mutations(account: String): List<Mutation>
    @Query("SELECT * FROM mutation WHERE account = :account ORDER BY `order`, id") fun observeMutations(account: String): Flow<List<Mutation>>
    @Insert(onConflict = OnConflictStrategy.REPLACE) suspend fun put(mutation: Mutation)
    @Query("DELETE FROM mutation WHERE id = :id AND account = :account") suspend fun remove(account: String, id: String)
    @Query("DELETE FROM mutation WHERE account = :account") suspend fun clearMutations(account: String)
    @Query("UPDATE mutation SET target = :next WHERE account = :account AND target = :old") suspend fun retarget(account: String, old: String, next: String)
    @Insert(onConflict = OnConflictStrategy.IGNORE) suspend fun insertCandidate(candidate: Candidate): Long
    @Query("SELECT * FROM candidate WHERE account = :account ORDER BY date DESC") fun candidates(account: String): Flow<List<Candidate>>
    @Query("SELECT * FROM candidate WHERE account = :account AND fingerprint = :fingerprint LIMIT 1")
    suspend fun candidate(account: String, fingerprint: String): Candidate?
    @Query("DELETE FROM candidate WHERE account = :account AND fingerprint = :fingerprint") suspend fun removeCandidate(account: String, fingerprint: String)
    @Query("DELETE FROM candidate WHERE account = :account") suspend fun clearCandidates(account: String)
    @Query("DELETE FROM seenSms WHERE account = :account") suspend fun clearSeen(account: String)
    @Query("DELETE FROM seenPayment WHERE account = :account") suspend fun clearSeenPayments(account: String)
    @Insert(onConflict = OnConflictStrategy.IGNORE) suspend fun insertSeenPayment(payment: SeenPayment): Long
}
@Database(entities = [CacheRow::class, Mutation::class, Candidate::class, SeenSms::class, SeenPayment::class], version = 5, exportSchema = false)
abstract class SpendraDb : RoomDatabase() { abstract fun dao(): SpendraDao }
@Module @InstallIn(SingletonComponent::class)
object DatabaseModule {
    @Provides @Singleton fun db(@ApplicationContext context: Context): SpendraDb =
        Room.databaseBuilder(context, SpendraDb::class.java, "spendra.db")
            .addMigrations(object : androidx.room.migration.Migration(1, 2) {
                override fun migrate(db: androidx.sqlite.db.SupportSQLiteDatabase) {
                    db.execSQL("ALTER TABLE Candidate ADD COLUMN confidence REAL NOT NULL DEFAULT 0.84")
                }
            }, object : androidx.room.migration.Migration(2, 3) {
                override fun migrate(db: androidx.sqlite.db.SupportSQLiteDatabase) {
                    db.execSQL("CREATE TABLE IF NOT EXISTS Candidate_new (account TEXT NOT NULL, fingerprint TEXT NOT NULL, title TEXT NOT NULL, amount REAL NOT NULL, date TEXT NOT NULL, sender TEXT NOT NULL, PRIMARY KEY(account, fingerprint))")
                    db.execSQL("INSERT INTO Candidate_new (account, fingerprint, title, amount, date, sender) SELECT account, fingerprint, title, amount, date, sender FROM Candidate")
                    db.execSQL("DROP TABLE Candidate")
                    db.execSQL("ALTER TABLE Candidate_new RENAME TO Candidate")
                }
            }, object : androidx.room.migration.Migration(3, 4) {
                override fun migrate(db: androidx.sqlite.db.SupportSQLiteDatabase) {
                    db.execSQL("CREATE TABLE IF NOT EXISTS SeenPayment (account TEXT NOT NULL, provider TEXT NOT NULL, fingerprint TEXT NOT NULL, createdAt INTEGER NOT NULL, PRIMARY KEY(account, provider, fingerprint))")
                }
            }, object : androidx.room.migration.Migration(4, 5) {
                override fun migrate(db: androidx.sqlite.db.SupportSQLiteDatabase) {
                    db.execSQL("ALTER TABLE Candidate ADD COLUMN source TEXT NOT NULL DEFAULT 'mobile_sms'")
                }
            }).build()
    @Provides fun dao(db: SpendraDb): SpendraDao = db.dao()
}
