package com.answel.sdk.ui.views

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import com.answel.sdk.Answel
import com.answel.sdk.ui.compose.AnswelCarousel
import com.answel.sdk.ui.compose.AnswelHelpCenter
import com.answel.sdk.ui.compose.AnswelMessenger

/**
 * Activity wrapper for Answel UI screens.
 * Use this for View-based apps or when launching from an Intent.
 *
 * Launch with:
 * ```kotlin
 * val intent = Intent(context, AnswelActivity::class.java).apply {
 *     putExtra(AnswelActivity.EXTRA_SCREEN, AnswelActivity.SCREEN_MESSENGER)
 * }
 * startActivity(intent)
 * ```
 */
class AnswelActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val screen = intent.getStringExtra(EXTRA_SCREEN) ?: SCREEN_MESSENGER
        val carouselId = intent.getStringExtra(EXTRA_CAROUSEL_ID)
        val conversationId = intent.getStringExtra(EXTRA_CONVERSATION_ID)

        setContent {
            MaterialTheme {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = Answel.theme.backgroundColor
                ) {
                    when (screen) {
                        SCREEN_MESSENGER -> {
                            AnswelMessenger(
                                onClose = { finish() },
                                initialConversationId = conversationId
                            )
                        }
                        SCREEN_HELP_CENTER -> {
                            AnswelHelpCenter(
                                onClose = { finish() },
                                onStartConversation = {
                                    // Switch to messenger
                                    intent.putExtra(EXTRA_SCREEN, SCREEN_MESSENGER)
                                    recreate()
                                }
                            )
                        }
                        SCREEN_CAROUSEL -> {
                            if (carouselId != null) {
                                AnswelCarousel(
                                    carouselId = carouselId,
                                    onDismiss = { finish() },
                                    onComplete = { finish() }
                                )
                            } else {
                                finish()
                            }
                        }
                        else -> {
                            AnswelMessenger(
                                onClose = { finish() }
                            )
                        }
                    }
                }
            }
        }
    }

    companion object {
        const val EXTRA_SCREEN = "answel_screen"
        const val EXTRA_CAROUSEL_ID = "answel_carousel_id"
        const val EXTRA_CONVERSATION_ID = "answel_conversation_id"

        const val SCREEN_MESSENGER = "messenger"
        const val SCREEN_HELP_CENTER = "help_center"
        const val SCREEN_CAROUSEL = "carousel"
    }
}
