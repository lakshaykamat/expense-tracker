package app.vercel.yourspendra.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.AbsoluteAlignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import app.vercel.yourspendra.data.Expense
import kotlin.math.roundToInt

@Composable fun ExpenseRow(e: Expense, edit: () -> Unit, delete: () -> Unit, showActions: Boolean = true) {
    var drag by remember(e._id) { mutableFloatStateOf(0f) }
    var dragging by remember(e._id) { mutableStateOf(false) }
    val offset by animateFloatAsState(
        targetValue = drag,
        animationSpec = if (dragging) snap() else tween(UI_MOTION_MS),
        label = "Expense swipe"
    )
    val currentEdit by rememberUpdatedState(edit)
    val currentDelete by rememberUpdatedState(delete)
    val currentOffset by rememberUpdatedState(offset)
    val density = LocalDensity.current
    val threshold = with(density) { 80.dp.toPx() }
    val limit = with(density) { 120.dp.toPx() }

    Box(Modifier.fillMaxWidth().clipToBounds().semantics {
        customActions = listOf(
            CustomAccessibilityAction("Edit expense") { currentEdit(); true },
            CustomAccessibilityAction("Delete expense") { currentDelete(); true }
        )
    }) {
        if (offset != 0f) {
            val deleting = offset > 0f
            Box(Modifier.matchParentSize(), contentAlignment = if (deleting) AbsoluteAlignment.CenterLeft else AbsoluteAlignment.CenterRight) {
                Box(Modifier.padding(horizontal = 8.dp).size(44.dp, 36.dp)
                    .background(if (deleting) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary,
                        RoundedCornerShape(8.dp)), contentAlignment = Alignment.Center) {
                    Icon(if (deleting) Icons.Default.Delete else Icons.Default.Edit, null,
                        tint = if (deleting) MaterialTheme.colorScheme.onError else MaterialTheme.colorScheme.onPrimary)
                }
            }
        }
        Box(Modifier.fillMaxWidth().absoluteOffset { IntOffset(offset.roundToInt(), 0) }
            .background(MaterialTheme.colorScheme.background)
            .pointerInput(e._id, threshold, limit) {
                detectHorizontalDragGestures(
                    onDragStart = { drag = currentOffset; dragging = true },
                    onHorizontalDrag = { _, amount -> drag = (drag + amount).coerceIn(-limit, limit) },
                    onDragCancel = { dragging = false; drag = 0f },
                    onDragEnd = {
                        val distance = drag
                        dragging = false
                        drag = 0f
                        if (distance <= -threshold) currentEdit()
                        else if (distance >= threshold) currentDelete()
                    }
                )
            }) {
            ExpenseRowContent(e, currentEdit, currentDelete, showActions)
        }
    }
}

