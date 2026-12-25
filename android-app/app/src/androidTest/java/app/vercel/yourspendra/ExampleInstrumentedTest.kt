package app.vercel.yourspendra

import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class AuthenticationScreenTest {
    @get:Rule val compose = createAndroidComposeRule<MainActivity>()

    @Test fun signedOutUserCanSwitchToRegistration() {
        compose.onNodeWithText("Welcome back").assertIsDisplayed()
        compose.onNodeWithText("New to Spendra? Sign up").performClick()
        compose.onNodeWithText("Create an account").assertIsDisplayed()
        compose.onNodeWithText("Already have an account? Sign in").performClick()
        compose.onNodeWithText("Welcome back").assertIsDisplayed()
    }
}
