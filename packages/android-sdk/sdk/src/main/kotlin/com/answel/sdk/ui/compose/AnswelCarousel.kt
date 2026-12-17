package com.answel.sdk.ui.compose

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.answel.sdk.Answel
import com.answel.sdk.core.Carousel
import com.answel.sdk.core.CarouselScreen
import com.answel.sdk.core.Logger
import com.answel.sdk.ui.AnswelStrings
import com.answel.sdk.ui.AnswelThemed
import com.answel.sdk.ui.AnswelTokens
import com.answel.sdk.ui.answelColors
import kotlinx.coroutines.launch

/**
 * Swipeable carousel composable for onboarding and engagement.
 *
 * @param carouselId The carousel ID to display
 * @param onDismiss Callback when user dismisses the carousel
 * @param onComplete Callback when user completes the carousel
 * @param modifier Modifier for the root layout
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun AnswelCarousel(
    carouselId: String,
    onDismiss: () -> Unit,
    onComplete: () -> Unit,
    modifier: Modifier = Modifier
) {
    var carousel by remember { mutableStateOf<Carousel?>(null) }
    var isLoading by remember { mutableStateOf(true) }

    LaunchedEffect(carouselId) {
        try {
            val (visitorId, token) = Answel.requireVisitor()
            val api = Answel.apiClientInternal
            carousel = api?.listActiveCarousels(visitorId, token)?.firstOrNull { it.id == carouselId }
            if (carousel != null) {
                api?.recordCarouselImpression(carouselId, visitorId, token, "shown", 0)
            }
        } catch (e: Exception) {
            Logger.w("Carousel load failed", e)
        } finally {
            isLoading = false
        }
    }

    AnswelThemed {
        val colors = answelColors()
        Surface(
            modifier = modifier.fillMaxSize(),
            color = colors.background
        ) {
            when {
                isLoading -> {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center
                    ) {
                        AnswelSpinner()
                    }
                }
                carousel == null || carousel!!.screens.isEmpty() -> {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(AnswelStrings.forLanguage(Answel.language).carouselNotFound, color = colors.muted)
                    }
                }
                else -> {
                    CarouselContent(
                        carousel = carousel!!,
                        onDismiss = onDismiss,
                        onComplete = onComplete
                    )
                }
            }
        }
    }
}

/**
 * Carousel composable with pre-loaded screens.
 *
 * @param screens List of carousel screens to display
 * @param carouselId Optional carousel ID for tracking
 * @param onDismiss Callback when user dismisses the carousel
 * @param onComplete Callback when user completes the carousel
 * @param modifier Modifier for the root layout
 */
@Composable
fun AnswelCarousel(
    screens: List<CarouselScreen>,
    carouselId: String? = null,
    onDismiss: () -> Unit,
    onComplete: () -> Unit,
    modifier: Modifier = Modifier
) {
    AnswelThemed {
        val colors = answelColors()
        Surface(
            modifier = modifier.fillMaxSize(),
            color = colors.background
        ) {
            if (screens.isEmpty()) {
                Box(
                    modifier = Modifier.fillMaxSize(),
                    contentAlignment = Alignment.Center
                ) {
                    Text(AnswelStrings.forLanguage(Answel.language).carouselNotFound, color = colors.muted)
                }
            } else {
                CarouselContent(
                    carousel = Carousel(id = carouselId ?: "", name = null, screens = screens),
                    onDismiss = onDismiss,
                    onComplete = onComplete
                )
            }
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun CarouselContent(
    carousel: Carousel,
    onDismiss: () -> Unit,
    onComplete: () -> Unit
) {
    val colors = answelColors()
    val strings = remember { AnswelStrings.forLanguage(Answel.language) }
    val scope = rememberCoroutineScope()
    val pagerState = rememberPagerState(pageCount = { carousel.screens.size })


    Box(modifier = Modifier.fillMaxSize()) {
        HorizontalPager(
            state = pagerState,
            modifier = Modifier.fillMaxSize()
        ) { page ->
            CarouselScreenContent(
                screen = carousel.screens[page],
                isLastScreen = page == carousel.screens.size - 1,
                onNext = {
                    scope.launch {
                        if (page < carousel.screens.size - 1) {
                            pagerState.animateScrollToPage(page + 1)
                        } else {
                            recordImpression(carousel.id, "completed", page)
                            onComplete()
                        }
                    }
                }
            )
        }

        // Close button
        IconButton(
            onClick = {
                scope.launch {
                    recordImpression(carousel.id, "dismissed", pagerState.currentPage)
                    onDismiss()
                }
            },
            modifier = Modifier
                .align(Alignment.TopEnd)
                .padding(AnswelTokens.SpaceLg)
                .size(AnswelTokens.IconButtonSize)
                .background(colors.surface2, CircleShape)
        ) {
            Icon(
                Icons.Default.Close,
                contentDescription = strings.close,
                tint = colors.muted,
                modifier = Modifier.size(16.dp)
            )
        }

        // Page indicators
        Row(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(bottom = 100.dp),
            horizontalArrangement = Arrangement.Center
        ) {
            repeat(carousel.screens.size) { index ->
                val isCurrent = index == pagerState.currentPage
                Box(
                    modifier = Modifier
                        .padding(horizontal = 3.dp)
                        .size(width = if (isCurrent) 16.dp else 6.dp, height = 6.dp)
                        .clip(CircleShape)
                        .background(if (isCurrent) colors.text else colors.borderStrong)
                )
            }
        }
    }
}

@Composable
private fun CarouselScreenContent(
    screen: CarouselScreen,
    isLastScreen: Boolean,
    onNext: () -> Unit
) {
    val colors = answelColors()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        if (screen.imageUrl != null) {
            AsyncImage(
                model = screen.imageUrl,
                contentDescription = null,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(250.dp)
                    .clip(RoundedCornerShape(AnswelTokens.RadiusPanel)),
                contentScale = ContentScale.Fit
            )
            Spacer(modifier = Modifier.height(32.dp))
        }

        if (screen.title != null) {
            Text(
                text = screen.title,
                fontSize = 24.sp,
                fontWeight = FontWeight.SemiBold,
                color = colors.text,
                textAlign = TextAlign.Center
            )
            Spacer(modifier = Modifier.height(16.dp))
        }

        if (screen.body != null) {
            Text(
                text = screen.body,
                fontSize = 16.sp,
                color = colors.muted,
                textAlign = TextAlign.Center,
                lineHeight = 24.sp
            )
        }

        Spacer(modifier = Modifier.height(48.dp))

        AnswelPillButton(
            text = screen.buttons.firstOrNull { it.action == "next" || it.action == "dismiss" }?.text
                ?: AnswelStrings.forLanguage(Answel.language).let { if (isLastScreen) it.getStarted else it.next },
            onClick = onNext,
            modifier = Modifier.fillMaxWidth()
        )
    }
}

private suspend fun recordImpression(carouselId: String, action: String, screenIndex: Int) {
    if (carouselId.isEmpty()) return
    try {
        val (visitorId, token) = Answel.requireVisitor()
        Answel.apiClientInternal?.recordCarouselImpression(carouselId, visitorId, token, action, screenIndex)
    } catch (e: Exception) {
        Logger.w("Carousel impression failed", e)
    }
}
