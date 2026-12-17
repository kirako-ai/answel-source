package com.answel.sdk.ui.compose

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.MenuBook
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.answel.sdk.Answel
import com.answel.sdk.core.Article
import com.answel.sdk.core.Logger
import com.answel.sdk.ui.AnswelStrings
import com.answel.sdk.ui.AnswelThemed
import com.answel.sdk.ui.AnswelTokens
import com.answel.sdk.ui.answelColors
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Help center UI composable with article search and display.
 *
 * @param onClose Callback when user wants to close the help center
 * @param onStartConversation Optional callback to start a conversation
 * @param modifier Modifier for the root layout
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AnswelHelpCenter(
    onClose: () -> Unit,
    onStartConversation: (() -> Unit)? = null,
    modifier: Modifier = Modifier
) {
    var selectedArticle by remember { mutableStateOf<Article?>(null) }

    AnswelThemed {
        Surface(
            modifier = modifier.fillMaxSize(),
            color = answelColors().background
        ) {
            if (selectedArticle != null) {
                ArticleDetail(
                    article = selectedArticle!!,
                    onBack = { selectedArticle = null },
                    onStartConversation = onStartConversation
                )
            } else {
                ArticleList(
                    onArticleSelected = { selectedArticle = it },
                    onClose = onClose,
                    onStartConversation = onStartConversation
                )
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ArticleList(
    onArticleSelected: (Article) -> Unit,
    onClose: () -> Unit,
    onStartConversation: (() -> Unit)?
) {
    val colors = answelColors()
    val strings = remember { AnswelStrings.forLanguage(Answel.language) }
    val scope = rememberCoroutineScope()
    var searchJob by remember { mutableStateOf<Job?>(null) }
    var articles by remember { mutableStateOf<List<Article>>(emptyList()) }
    var searchResults by remember { mutableStateOf<List<Article>?>(null) }
    var isLoading by remember { mutableStateOf(true) }
    var searchQuery by remember { mutableStateOf("") }
    var isSearching by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        try {
            articles = Answel.apiClientInternal?.getArticles(
                Answel.visitorId,
                Answel.sessionToken,
                Answel.language
            ) ?: emptyList()
        } catch (e: Exception) {
            Logger.w("Article list failed", e)
        } finally {
            isLoading = false
        }
    }

    fun performSearch(query: String) {
        if (query.isBlank()) {
            searchResults = null
            return
        }
        searchJob?.cancel()
        searchJob = scope.launch {
            delay(300)
            isSearching = true
            try {
                searchResults = Answel.apiClientInternal?.searchArticles(
                    Answel.visitorId,
                    Answel.sessionToken,
                    query,
                    Answel.language
                )
            } catch (e: Exception) {
                Logger.w("Article search failed", e)
            } finally {
                isSearching = false
            }
        }
    }

    Scaffold(
        containerColor = colors.background,
        topBar = {
            AnswelTopBar(
                title = strings.helpCenter,
                navigationIcon = {
                    IconButton(onClick = onClose) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = strings.close)
                    }
                }
            )
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
        ) {
            OutlinedTextField(
                value = searchQuery,
                onValueChange = {
                    searchQuery = it
                    performSearch(it)
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(AnswelTokens.SpaceXl),
                placeholder = { Text(strings.searchArticles, color = colors.muted) },
                leadingIcon = {
                    Icon(Icons.Default.Search, contentDescription = null, tint = colors.muted)
                },
                singleLine = true,
                shape = RoundedCornerShape(AnswelTokens.RadiusInput),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = colors.text,
                    unfocusedTextColor = colors.text,
                    focusedContainerColor = colors.surface,
                    unfocusedContainerColor = colors.surface,
                    focusedBorderColor = colors.borderStrong,
                    unfocusedBorderColor = colors.border,
                    cursorColor = colors.text
                )
            )

            val displayArticles = searchResults ?: articles

            when {
                isLoading -> {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center
                    ) {
                        AnswelSpinner()
                    }
                }
                isSearching -> {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center
                    ) {
                        AnswelSpinner()
                    }
                }
                displayArticles.isEmpty() -> {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center
                    ) {
                        AnswelEmptyState(
                            icon = if (searchQuery.isNotBlank()) Icons.Default.Search else Icons.Outlined.MenuBook,
                            message = if (searchQuery.isNotBlank()) strings.noResults else strings.noArticles,
                            action = onStartConversation?.let { start ->
                                { AnswelPillButton(text = strings.contactSupport, onClick = start) }
                            }
                        )
                    }
                }
                else -> {
                    LazyColumn(modifier = Modifier.fillMaxSize()) {
                        items(displayArticles) { article ->
                            ArticleItem(
                                article = article,
                                onClick = { onArticleSelected(article) }
                            )
                        }

                        if (onStartConversation != null) {
                            item {
                                Spacer(modifier = Modifier.height(16.dp))
                                Box(
                                    modifier = Modifier.fillMaxWidth(),
                                    contentAlignment = Alignment.Center
                                ) {
                                    TextButton(onClick = onStartConversation) {
                                        Text(
                                            strings.cantFind,
                                            color = colors.accent,
                                            textAlign = TextAlign.Center
                                        )
                                    }
                                }
                                Spacer(modifier = Modifier.height(16.dp))
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ArticleItem(
    article: Article,
    onClick: () -> Unit
) {
    val colors = answelColors()

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = AnswelTokens.SpaceXl, vertical = AnswelTokens.SpaceLg)
    ) {
        Icon(
            Icons.Outlined.Description,
            contentDescription = null,
            tint = colors.muted,
            modifier = Modifier
                .padding(top = 2.dp)
                .size(18.dp)
        )
        Spacer(modifier = Modifier.width(AnswelTokens.SpaceLg))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = article.title,
                fontWeight = FontWeight.Medium,
                color = colors.text,
                fontSize = 15.sp
            )
            val excerpt = article.content?.let(::plainExcerpt)
            if (!excerpt.isNullOrBlank()) {
                Spacer(modifier = Modifier.height(AnswelTokens.SpaceXs))
                Text(
                    text = excerpt,
                    color = colors.muted,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    fontSize = 14.sp
                )
            }
        }
    }
    AnswelDivider()
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ArticleDetail(
    article: Article,
    onBack: () -> Unit,
    onStartConversation: (() -> Unit)?
) {
    val colors = answelColors()
    val strings = remember { AnswelStrings.forLanguage(Answel.language) }

    Scaffold(
        containerColor = colors.background,
        topBar = {
            AnswelTopBar(
                title = strings.article,
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = strings.back)
                    }
                }
            )
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .verticalScroll(rememberScrollState())
                .padding(AnswelTokens.SpaceXl)
        ) {
            Text(
                text = article.title,
                fontSize = 22.sp,
                fontWeight = FontWeight.SemiBold,
                color = colors.text,
                lineHeight = 28.sp
            )

            Spacer(modifier = Modifier.height(AnswelTokens.SpaceXl))

            Text(
                text = article.content?.let(::plainText) ?: "",
                color = colors.text,
                fontSize = 15.sp,
                lineHeight = 24.sp
            )

            if (onStartConversation != null) {
                Spacer(modifier = Modifier.height(AnswelTokens.SpaceXxl))
                AnswelDivider()
                Spacer(modifier = Modifier.height(AnswelTokens.SpaceXl))

                Text(
                    text = strings.stillNeedHelp,
                    fontWeight = FontWeight.Medium,
                    color = colors.text
                )
                Spacer(modifier = Modifier.height(AnswelTokens.SpaceMd))
                AnswelPillButton(text = strings.contactSupport, onClick = onStartConversation)
            }
        }
    }
}

/** Article content is Markdown: show it as plain text (no Markdown renderer in the SDK). */
internal fun plainText(markdown: String): String = markdown
    .replace(Regex("!\\[[^\\]]*]\\([^)]*\\)"), "")
    .replace(Regex("\\[([^\\]]+)]\\([^)]*\\)"), "$1")
    .replace(Regex("(?m)^#{1,6}\\s*"), "")
    .replace(Regex("\\*{1,3}|`{1,3}"), "")
    .replace(Regex("<[^>]+>"), "")
    .trim()

internal fun plainExcerpt(markdown: String): String =
    plainText(markdown).replace(Regex("\\s+"), " ").take(160)
