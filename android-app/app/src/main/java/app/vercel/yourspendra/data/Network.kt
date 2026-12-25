package app.vercel.yourspendra.data

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import app.vercel.yourspendra.BuildConfig
import com.google.gson.Gson
import com.google.gson.JsonElement
import com.google.gson.JsonObject
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.ResponseBody
import retrofit2.Response
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import retrofit2.http.*
import java.io.IOException
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class SessionStore @Inject constructor(@ApplicationContext private val context: Context, private val gson: Gson) {
    private val prefs = context.getSharedPreferences("secure_session", Context.MODE_PRIVATE)
    private val alias = "spendra_session_v1"
    private fun key(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(alias, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        }.generateKey()
    }
    val sessions = kotlinx.coroutines.flow.MutableStateFlow<Session?>(null)
    fun restore() { sessions.value = read() }
    @Synchronized fun read(): Session? = try {
        val encoded = prefs.getString("value", null)
        if (encoded == null) null else {
            val bytes = Base64.decode(encoded, Base64.NO_WRAP)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, bytes.copyOfRange(0, 12)))
            gson.fromJson(String(cipher.doFinal(bytes.copyOfRange(12, bytes.size)), Charsets.UTF_8), Session::class.java)
        }
    } catch (_: Exception) { null }
    @Synchronized fun write(session: Session) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key())
        val bytes = cipher.iv + cipher.doFinal(gson.toJson(session).toByteArray(Charsets.UTF_8))
        check(prefs.edit().putString("value", Base64.encodeToString(bytes, Base64.NO_WRAP)).commit())
        sessions.value = session
    }
    @Synchronized fun clear() {
        prefs.edit().clear().commit()
        sessions.value = null
        app.vercel.yourspendra.widget.SpendingWidget.render(context, null)
    }
}

class ApiFailure(val status: Int, message: String) : IOException(message)
interface SpendraApi {
    @POST suspend fun post(@Url path: String, @Body body: JsonElement): Response<JsonObject>
    @PATCH suspend fun patch(@Url path: String, @Body body: JsonElement): Response<JsonObject>
    @GET suspend fun get(@Url path: String): Response<JsonObject>
    @DELETE suspend fun delete(@Url path: String): Response<JsonObject>
    @Streaming @GET("users/export/csv") suspend fun export(): Response<ResponseBody>
}

@Singleton
class Remote @Inject constructor(private val api: SpendraApi, private val gson: Gson) {
    private fun unwrap(response: Response<JsonObject>): JsonElement {
        if (!response.isSuccessful) {
            val raw = response.errorBody()?.string()
            val message = runCatching {
                val value = gson.fromJson(raw, JsonObject::class.java).get("message")
                if (value.isJsonArray) value.asJsonArray.joinToString("\n") { it.asString } else value.asString
            }.getOrNull() ?: "Request failed (${response.code()})"
            throw ApiFailure(response.code(), message)
        }
        return response.body()?.get("data") ?: com.google.gson.JsonNull.INSTANCE
    }
    suspend fun get(path: String): JsonElement = unwrap(api.get(path))
    suspend fun post(path: String, body: Any): JsonElement = unwrap(api.post(path, gson.toJsonTree(body)))
    suspend fun patch(path: String, body: Any): JsonElement = unwrap(api.patch(path, gson.toJsonTree(body)))
    suspend fun delete(path: String) { unwrap(api.delete(path)) }
    suspend fun export(): String {
        val response = api.export()
        if (!response.isSuccessful) throw ApiFailure(response.code(), "CSV export failed.")
        return response.body()?.string() ?: throw IOException("Empty CSV response.")
    }
}

@Module @InstallIn(SingletonComponent::class)
object NetworkModule {
    @Provides @Singleton fun gson(): Gson = Gson()
    @Provides @Singleton fun api(store: SessionStore, gson: Gson): SpendraApi {
        val refreshClient = OkHttpClient.Builder().callTimeout(25, java.util.concurrent.TimeUnit.SECONDS).build()
        val refreshLock = Any()
        val client = OkHttpClient.Builder().callTimeout(30, java.util.concurrent.TimeUnit.SECONDS)
            .addInterceptor { chain ->
                val request = chain.request()
                val public = request.url.encodedPath.trimEnd('/').endsWith("/mobile-version/android") ||
                    request.url.encodedPath.trimEnd('/').substringAfterLast('/') in setOf("login", "register", "refresh")
                if (public) return@addInterceptor chain.proceed(request)
                val session = store.read()
                fun authenticated(token: String) = request.newBuilder().header("Authorization", "Bearer $token").build()
                var response = chain.proceed(if (session != null) authenticated(session.access_token) else request)
                if (response.code == 401 && session != null) {
                    response.close()
                    val renewed = synchronized(refreshLock) {
                        val current = store.read()
                        if (current == null || current.user.id != session.user.id) null
                        else if (current.access_token != session.access_token) current
                        else {
                            val refreshRequest = Request.Builder().url(BuildConfig.API_URL + "auth/refresh")
                                .post(gson.toJson(mapOf("refresh_token" to current.refresh_token)).toRequestBody("application/json".toMediaType())).build()
                            refreshClient.newCall(refreshRequest).execute().use { result ->
                                if (result.isSuccessful) {
                                    val next = gson.fromJson(gson.fromJson(result.body!!.string(), JsonObject::class.java).get("data"), Session::class.java)
                                    if (next.user.id != current.user.id || store.read()?.user?.id != current.user.id) null
                                    else { store.write(next); next }
                                } else if (result.code == 401 || result.code == 403) { store.clear(); null }
                                else throw IOException("Session refresh failed (${result.code}).")
                            }
                        }
                    }
                    if (renewed == null) throw ApiFailure(401, "Session expired. Sign in again.")
                    response = chain.proceed(authenticated(renewed.access_token))
                }
                response
            }.build()
        return Retrofit.Builder().baseUrl(BuildConfig.API_URL).client(client)
            .addConverterFactory(GsonConverterFactory.create(gson)).build().create(SpendraApi::class.java)
    }
}
