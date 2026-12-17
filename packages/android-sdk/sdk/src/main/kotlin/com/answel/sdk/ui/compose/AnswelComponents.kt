package com.answel.sdk.ui.compose

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.answel.sdk.Answel
import com.answel.sdk.ui.AnswelTokens
import com.answel.sdk.ui.answelColors
import java.util.Locale

/** Monospaced caps text: times, section titles, sender names. */
@Composable
internal fun AnswelLabel(text: String, color: Color = answelColors().muted, modifier: Modifier = Modifier) {
    Text(
        text = text.uppercase(Locale.ROOT),
        style = AnswelTokens.LabelStyle,
        color = color,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
        modifier = modifier
    )
}

/** Monospaced caps label in a tinted frame: AI badge, statuses. */
@Composable
internal fun AnswelBadge(text: String, color: Color, modifier: Modifier = Modifier, showsDot: Boolean = false) {
    val shape = RoundedCornerShape(AnswelTokens.RadiusBadge)
    Row(
        modifier = modifier
            .clip(shape)
            .background(color.copy(alpha = 0.08f))
            .border(1.dp, color.copy(alpha = 0.35f), shape)
            .padding(horizontal = AnswelTokens.SpaceSm, vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (showsDot) {
            Box(
                modifier = Modifier
                    .size(6.dp)
                    .background(color, CircleShape)
            )
            Spacer(modifier = Modifier.width(AnswelTokens.SpaceXs))
        }
        Text(
            text = text.uppercase(Locale.ROOT),
            style = AnswelTokens.LabelStyle,
            color = color,
            maxLines = 1
        )
    }
}

/** Button filled with the client color; a pill unless the app set another button radius. */
@Composable
internal fun AnswelPillButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    isLoading: Boolean = false
) {
    val colors = answelColors()
    Button(
        onClick = onClick,
        enabled = enabled && !isLoading,
        modifier = modifier.heightIn(min = AnswelTokens.ButtonHeight),
        shape = RoundedCornerShape(colors.buttonRadius),
        colors = ButtonDefaults.buttonColors(
            containerColor = colors.fill,
            contentColor = colors.onFill,
            disabledContainerColor = colors.surface2,
            disabledContentColor = colors.muted
        ),
        contentPadding = PaddingValues(horizontal = AnswelTokens.SpaceXl, vertical = AnswelTokens.SpaceMd)
    ) {
        if (isLoading) {
            CircularProgressIndicator(
                modifier = Modifier.size(16.dp),
                color = colors.muted,
                strokeWidth = 2.dp
            )
            Spacer(modifier = Modifier.width(AnswelTokens.SpaceMd))
        }
        Text(text = text, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
    }
}

/** Spinner of the answel screens: thin and neutral. */
@Composable
internal fun AnswelSpinner(modifier: Modifier = Modifier) {
    CircularProgressIndicator(
        modifier = modifier.size(24.dp),
        color = answelColors().muted,
        strokeWidth = 2.dp
    )
}

/** Icon in a bordered tile, for the empty and error states. */
@Composable
internal fun AnswelIconTile(icon: ImageVector, tint: Color = answelColors().muted) {
    val colors = answelColors()
    val shape = RoundedCornerShape(AnswelTokens.RadiusCard)
    Box(
        modifier = Modifier
            .size(48.dp)
            .clip(shape)
            .background(colors.surface2)
            .border(1.dp, colors.border, shape),
        contentAlignment = Alignment.Center
    ) {
        Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(22.dp))
    }
}

/** Empty or error state: icon tile, message, optional action. */
@Composable
internal fun AnswelEmptyState(
    icon: ImageVector,
    message: String,
    iconTint: Color = answelColors().muted,
    action: (@Composable () -> Unit)? = null
) {
    val colors = answelColors()
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        AnswelIconTile(icon = icon, tint = iconTint)
        Spacer(modifier = Modifier.height(AnswelTokens.SpaceLg))
        Text(text = message, color = colors.muted, fontSize = 14.sp, textAlign = TextAlign.Center)
        if (action != null) {
            Spacer(modifier = Modifier.height(AnswelTokens.SpaceXl))
            action()
        }
    }
}

/** The workspace logo, when it set one. */
@Composable
internal fun AnswelLogo(size: Int = 24) {
    val logo = Answel.messengerSettingsInternal?.logo
    if (!logo.isNullOrBlank()) {
        AsyncImage(
            model = logo,
            contentDescription = null,
            contentScale = ContentScale.Fit,
            modifier = Modifier
                .size(size.dp)
                .clip(RoundedCornerShape(AnswelTokens.RadiusBadge))
        )
    }
}

/** Top bar of the answel screens: workspace logo and title, flat, with a bottom border. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun AnswelTopBar(
    title: String,
    navigationIcon: @Composable () -> Unit = {},
    actions: @Composable () -> Unit = {}
) {
    val colors = answelColors()
    Column {
        TopAppBar(
            title = {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    AnswelLogo()
                    if (!Answel.messengerSettingsInternal?.logo.isNullOrBlank()) {
                        Spacer(modifier = Modifier.width(AnswelTokens.SpaceMd))
                    }
                    Text(
                        text = title,
                        fontSize = 17.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            },
            navigationIcon = navigationIcon,
            actions = { actions() },
            colors = TopAppBarDefaults.topAppBarColors(
                containerColor = colors.background,
                scrolledContainerColor = colors.background,
                titleContentColor = colors.text,
                navigationIconContentColor = colors.muted,
                actionIconContentColor = colors.muted
            )
        )
        HorizontalDivider(color = colors.border)
    }
}

/** Divider between list rows. */
@Composable
internal fun AnswelDivider(modifier: Modifier = Modifier) {
    HorizontalDivider(modifier = modifier.fillMaxWidth(), color = answelColors().border)
}
