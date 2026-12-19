package com.example.spendra

import androidx.room.Room
import androidx.room.withTransaction
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import android.content.Context
import android.content.ContextWrapper
import android.content.SharedPreferences
import com.example.spendra.data.CacheRow
import com.example.spendra.data.Mutation
import com.example.spendra.data.SpendraDb
import com.example.spendra.data.Profile
import com.example.spendra.data.Remote
import com.example.spendra.data.Session
import com.example.spendra.data.SessionStore
import com.example.spendra.data.SpendraApi
import com.example.spendra.data.TrackerRepository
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
            override fun getPackageName() = "com.example.spendra.test"
        }
        val gson = Gson()
        val store = SessionStore(context, gson)
        val server = MockWebServer()
        server.start()
        try {
            store.write(Session("access", "refresh", Profile("test-account", "test@example.com")))
            val api = Retrofit.Builder().baseUrl(server.url("/"))
                .addConverterFactory(GsonConverterFactory.create(gson)).build().create(SpendraApi::class.java)
            val dao = db.dao()
            val repo = TrackerRepository(context, db, dao, store, Remote(api, gson), gson)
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
}
