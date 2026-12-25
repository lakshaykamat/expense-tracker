package app.vercel.yourspendra

import androidx.room.Room
import androidx.room.withTransaction
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import android.content.Context
import android.content.ContextWrapper
import android.content.SharedPreferences
import app.vercel.yourspendra.data.CacheRow
import app.vercel.yourspendra.data.Candidate
import app.vercel.yourspendra.data.AppMode
import app.vercel.yourspendra.data.AppModeStore
import app.vercel.yourspendra.data.ExpenseInput
import app.vercel.yourspendra.data.EssentialItem
import app.vercel.yourspendra.data.Mutation
import app.vercel.yourspendra.data.SpendraDb
import app.vercel.yourspendra.data.Profile
import app.vercel.yourspendra.data.Remote
import app.vercel.yourspendra.data.Session
import app.vercel.yourspendra.data.SessionStore
import app.vercel.yourspendra.data.SpendraApi
import app.vercel.yourspendra.data.TrackerRepository
import com.google.gson.Gson
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory

@RunWith(AndroidJUnit4::class)
class OfflineQueueTest {
    private lateinit var db: SpendraDb

    @Before fun open() {
        db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), SpendraDb::class.java).build()
    }

    @After fun close() = db.close()

    @Test fun queueIsOrderedAndRetargetingIsAccountScoped() = runBlocking {
        val dao = db.dao()
        db.withTransaction {
            dao.put(Mutation("create", "a", "expense-create", "local-1", "2026-02", "{}", 1))
            dao.put(Mutation("edit", "a", "expense-update", "local-1", "2026-03", "{}", 2))
            dao.put(Mutation("other", "b", "expense-update", "local-1", "2026-03", "{}", 3))
            dao.put(CacheRow("a", "refresh:2026-03", "true"))
        }
        assertEquals(listOf("create", "edit"), dao.mutations("a").map { it.id })
        db.withTransaction {
            dao.retarget("a", "local-1", "server-1")
            dao.remove("a", "create")
        }
        assertEquals("server-1", dao.mutations("a").single().target)
        assertEquals("local-1", dao.mutations("b").single().target)
        assertNull(dao.cache("a", "loaded:2026-03"))
        assertEquals("true", dao.cache("a", "refresh:2026-03")?.json)
    }

    @Test fun syncRetriesThenRetargetsAndRefreshes() = runBlocking {
        val base = ApplicationProvider.getApplicationContext<Context>()
        val context = object : ContextWrapper(base) {
            override fun getSharedPreferences(name: String, mode: Int): SharedPreferences =
                base.getSharedPreferences("offline-test-$name", mode)
            override fun getPackageName() = "app.vercel.yourspendra.test"
        }
        val gson = Gson()
        val store = SessionStore(context, gson)
        val mode = AppModeStore(context).also { it.set(AppMode.CLOUD) }
        val server = MockWebServer()
        server.start()
        try {
            store.write(Session("access", "refresh", Profile("test-account", "test@example.com")))
            val api = Retrofit.Builder().baseUrl(server.url("/"))
                .addConverterFactory(GsonConverterFactory.create(gson)).build().create(SpendraApi::class.java)
            val dao = db.dao()
            val repo = TrackerRepository(context, db, dao, store, mode, Remote(api, gson), gson)
            val body = """{"title":"Lunch","amount":50,"description":"","category":"Food","date":"2026-02-01","source":"mobile_manual","clientMutationId":"test-mutation"}"""
            dao.put(Mutation("create", "test-account", "expense-create", "local-1", "2026-02", body, 1))
            dao.put(Mutation("edit", "test-account", "expense-update", "local-1", "2026-02", body, 2))
            server.enqueue(MockResponse().setResponseCode(503))
            assertFalse(repo.sync())
            assertEquals(2, dao.mutations("test-account").size)
            server.enqueue(MockResponse().setBody("""{"data":{"_id":"server-1"}}"""))
            server.enqueue(MockResponse().setBody("""{"data":{"_id":"server-1"}}"""))
            server.enqueue(MockResponse().setBody("""{"data":[{"_id":"server-1","title":"Lunch","amount":50,"category":"Food","date":"2026-02-01"}]}"""))
            server.enqueue(MockResponse().setBody("""{"data":null}"""))
            assertTrue(repo.sync())
            assertTrue(dao.mutations("test-account").isEmpty())
            assertNull(dao.cache("test-account", "refresh:2026-02"))
            assertEquals("true", dao.cache("test-account", "loaded:2026-02")?.json)
            assertEquals("/expenses", server.takeRequest().path)
            assertEquals("/expenses", server.takeRequest().path)
            assertEquals("/expenses/server-1", server.takeRequest().path)
            assertEquals("/expenses?month=2026-02", server.takeRequest().path)
            assertEquals("/budgets/month/2026-02", server.takeRequest().path)
        } finally {
            server.shutdown()
            context.getSharedPreferences("secure_session", Context.MODE_PRIVATE).edit().clear().commit()
        }
    }

    @Test fun localModeKeepsTrackerChangesOutOfCloudQueueAndNetwork() = runBlocking {
        val base = ApplicationProvider.getApplicationContext<Context>()
        val context = object : ContextWrapper(base) {
            override fun getSharedPreferences(name: String, mode: Int): SharedPreferences =
                base.getSharedPreferences("local-mode-test-$name", mode)
            override fun getPackageName() = "app.vercel.yourspendra.localtest"
        }
        val gson = Gson()
        val store = SessionStore(context, gson)
        store.write(Session("access", "refresh", Profile("local-test-account", "test@example.com")))
        val mode = AppModeStore(context)
        assertEquals(AppMode.LOCAL, mode.current())
        val server = MockWebServer()
        server.start()
        try {
            val api = Retrofit.Builder().baseUrl(server.url("/"))
                .addConverterFactory(GsonConverterFactory.create(gson)).build().create(SpendraApi::class.java)
            val repo = TrackerRepository(context, db, db.dao(), store, mode, Remote(api, gson), gson)
            val month = "2026-02"
            repo.saveExpense(ExpenseInput("Lunch", 50.0, "", "Food", "$month-01"))
            repo.saveBudget(month, listOf(EssentialItem("Food", 500.0, "Food")), null)

            val workspace = repo.workspaceId("local-test-account")
            assertTrue(workspace.startsWith("local-"))
            assertTrue(db.dao().mutations("local-test-account").isEmpty())
            assertTrue(db.dao().mutations(workspace).isEmpty())
            assertEquals(1, gson.fromJson<List<app.vercel.yourspendra.data.Expense>>(
                db.dao().cache(workspace, "expenses:$month")!!.json,
                object : com.google.gson.reflect.TypeToken<List<app.vercel.yourspendra.data.Expense>>() {}.type
            ).size)

            db.dao().insertCandidate(Candidate(workspace, "fingerprint", "Coffee", 25.0, "$month-02", "BANK"))
            repo.approveCandidate("fingerprint", ExpenseInput("Coffee", 25.0, "", "Food", "$month-02"))

            assertTrue(repo.sync())
            assertNull(repo.checkForUpdate())
            repo.loadMonth(month)
            repo.profile()
            val csv = repo.export()
            assertTrue(csv.contains("Lunch"))
            assertTrue(csv.contains("Coffee"))
            assertTrue(csv.contains("BUDGETS"))
            assertEquals(0, server.requestCount)
        } finally {
            server.shutdown()
        }
    }

    @Test fun turningOnLocalModeDownloadsTheCompleteCloudExport() = runBlocking {
        val base = ApplicationProvider.getApplicationContext<Context>()
        val context = object : ContextWrapper(base) {
            override fun getSharedPreferences(name: String, mode: Int): SharedPreferences =
                base.getSharedPreferences("cloud-copy-test-$name", mode)
            override fun getPackageName() = "app.vercel.yourspendra.copytest"
        }
        val gson = Gson()
        val store = SessionStore(context, gson)
        store.write(Session("access", "refresh", Profile("copy-test-account", "test@example.com")))
        val mode = AppModeStore(context).also { it.set(AppMode.CLOUD) }
        val server = MockWebServer()
        server.start()
        try {
            val csv = """EXPENSES
_id,title,amount,description,category,date,createdAt,updatedAt
expense-1,Coffee,100,,Food,2026-02-01,2026-02-01,2026-02-01

BUDGETS
_id,month,essentialItems,totalBudget,userId,createdAt,updatedAt
budget-1,2026-02,"[{""name"":""Food"",""amount"":500}]",500,copy-test-account,2026-02-01,2026-02-01"""
            server.enqueue(MockResponse().setHeader("Content-Type", "text/csv").setBody(csv))
            val api = Retrofit.Builder().baseUrl(server.url("/"))
                .addConverterFactory(GsonConverterFactory.create(gson)).build().create(SpendraApi::class.java)
            val repo = TrackerRepository(context, db, db.dao(), store, mode, Remote(api, gson), gson)

            repo.setMode(AppMode.LOCAL)

            assertEquals(AppMode.LOCAL, mode.current())
            val workspace = repo.workspaceId("copy-test-account")
            val expenses = gson.fromJson<List<app.vercel.yourspendra.data.Expense>>(
                db.dao().cache(workspace, "expenses:2026-02")!!.json,
                object : com.google.gson.reflect.TypeToken<List<app.vercel.yourspendra.data.Expense>>() {}.type
            )
            assertEquals(listOf("expense-1"), expenses.map { it._id })
            assertEquals(500.0, gson.fromJson<app.vercel.yourspendra.data.Budget>(
                db.dao().cache(workspace, "budget:2026-02")!!.json,
                app.vercel.yourspendra.data.Budget::class.java
            ).limit, 0.0)
            assertTrue(db.dao().mutations("copy-test-account").isEmpty())
            assertEquals("/users/export/csv", server.takeRequest().path)
        } finally {
            server.shutdown()
        }
    }
}
