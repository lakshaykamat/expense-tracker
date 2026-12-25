package app.vercel.yourspendra.ui.theme

import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.unit.dp

private val Light = lightColorScheme(
    primary = Green, onPrimary = Color.White, background = Paper, onBackground = Ink,
    primaryContainer = Color(0xFFD5F3E5), onPrimaryContainer = Color(0xFF003829),
    secondary = Color(0xFF426657), onSecondary = Color.White,
    tertiary = Color(0xFF48636D), onTertiary = Color.White,
    tertiaryContainer = Color(0xFFD2E8EF), onTertiaryContainer = Ink,
    inversePrimary = Color(0xFF67D8AE), surfaceTint = Green,
    surface = Panel, onSurface = Ink, onSurfaceVariant = Muted, outline = Line,
    surfaceContainerLowest = Color(0xFFFFFFFF), surfaceContainerLow = Panel,
    surfaceContainer = Paper, surfaceContainerHigh = Color(0xFFEAECE7),
    surfaceContainerHighest = Color(0xFFE2E6E1),
    surfaceVariant = Color(0xFFEAECE7), secondaryContainer = Color(0xFFE2EEE6),
    onSecondaryContainer = Ink
)
@Composable fun SpendraTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = Light, typography = SpendraTypography,
        shapes = Shapes(extraSmall = RoundedCornerShape(5.dp), small = RoundedCornerShape(8.dp),
            medium = RoundedCornerShape(12.dp), large = RoundedCornerShape(16.dp)), content = content)
}
