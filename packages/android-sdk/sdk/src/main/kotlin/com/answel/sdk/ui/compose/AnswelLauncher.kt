package com.answel.sdk.ui.compose

import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Chat
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.FloatingActionButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.answel.sdk.Answel
import com.answel.sdk.ui.AnswelStrings
import com.answel.sdk.ui.rememberAnswelColors

/**
 * Floating action button that opens the Answel messenger: flat, filled with the client color.
 *
 * @param modifier Modifier for the FAB
 * @param onClick Optional custom click handler. If null, opens the messenger.
 */
@Composable
fun AnswelLauncher(
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null
) {
    val context = LocalContext.current
    val colors = rememberAnswelColors()

    FloatingActionButton(
        onClick = { onClick?.invoke() ?: Answel.present(context) },
        modifier = modifier.size(colors.launcherSize),
        shape = CircleShape,
        containerColor = colors.fill,
        contentColor = colors.onFill,
        // Flat, as the widget launcher: no shadow.
        elevation = FloatingActionButtonDefaults.elevation(
            defaultElevation = 0.dp,
            pressedElevation = 0.dp,
            focusedElevation = 0.dp,
            hoveredElevation = 0.dp
        )
    ) {
        Icon(
            imageVector = Icons.AutoMirrored.Filled.Chat,
            contentDescription = AnswelStrings.forLanguage(Answel.language).openChat
        )
    }
}
