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
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.answel.sdk.Answel
import com.answel.sdk.core.Article
import com.answel.sdk.core.Logger
import com.answel.sdk.ui.AnswelStrings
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
    val theme = Answel.theme
    var selectedArticle by remember { mutableStateOf<Article?>(null) }

    Surface(
        modifier = modifier.fillMaxSize(),
        color = theme.backgroundColor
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

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ArticleList(
    onArticleSelected: (Article) -> Unit,
    onClose: () -> Unit,
    onStartConversation: (() -> Unit)?
) {
    val theme = Answel.theme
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
        topBar = {
            TopAppBar(
                title = { Text(strings.helpCenter) },
                navigationIcon = {
                    IconButton(onClick = onClose) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = strings.close)
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = theme.backgroundColor
                )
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
                    .padding(16.dp),
                placeholder = { Text(strings.searchArticles) },
                leadingIcon = {
                    Icon(Icons.Default.Search, contentDescription = null)
                },
                singleLine = true,
                shape = RoundedCornerShape(24.dp)
            )

            val displayArticles = searchResults ?: articles

            when {
                isLoading -> {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center
                    ) {
                        CircularProgressIndicator(color = theme.primaryColor)
                    }
                }
                isSearching -> {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center
                    ) {
                        CircularProgressIndicator(color = theme.primaryColor)
                    }
                }
                displayArticles.isEmpty() -> {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Text(
                                if (searchQuery.isNotBlank()) strings.noResults else strings.noArticles,
                                color = theme.secondaryTextColor
                            )
                            if (onStartConversation != null) {
                                Spacer(modifier = Modifier.height(16.dp))
                                Button(
                                    onClick = onStartConversation,
                                    colors = ButtonDefaults.buttonColors(containerColor = theme.primaryColor)
                                ) {
                                    Text(strings.contactSupport)
                                }
                            }
                        }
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
                                            color = theme.primaryColor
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
    val theme = Answel.theme

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(16.dp)
    ) {
        Text(
            text = article.title,
            fontWeight = FontWeight.Medium,
            color = theme.textColor
        )
        val excerpt = article.content?.let(::plainExcerpt)
        if (!excerpt.isNullOrBlank()) {
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = excerpt,
                color = theme.secondaryTextColor,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                fontSize = 14.sp
            )
        }
    }
    HorizontalDivider()
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ArticleDetail(
    article: Article,
    onBack: () -> Unit,
    onStartConversation: (() -> Unit)?
) {
    val theme = Answel.theme
    val strings = remember { AnswelStrings.forLanguage(Answel.language) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(strings.article) },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = strings.back)
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = theme.backgroundColor
                )
            )
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .verticalScroll(rememberScrollState())
                .padding(16.dp)
        ) {
            Text(
                text = article.title,
                fontSize = 24.sp,
                fontWeight = FontWeight.Bold,
                color = theme.textColor
            )

            Spacer(modifier = Modifier.height(16.dp))

            Text(
                text = article.content?.let(::plainText) ?: "",
                color = theme.textColor,
                lineHeight = 24.sp
            )

            if (onStartConversation != null) {
                Spacer(modifier = Modifier.height(32.dp))
                HorizontalDivider()
                Spacer(modifier = Modifier.height(16.dp))

                Text(
                    text = strings.stillNeedHelp,
                    fontWeight = FontWeight.Medium,
                    color = theme.textColor
                )
                Spacer(modifier = Modifier.height(8.dp))
                Button(
                    onClick = onStartConversation,
                    colors = ButtonDefaults.buttonColors(containerColor = theme.primaryColor)
                ) {
                    Text(strings.contactSupport)
                }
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
