package com.answel.sdk.ui.compose

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.answel.sdk.Answel
import com.answel.sdk.core.Conversation
import com.answel.sdk.core.Logger
import com.answel.sdk.core.Message
import com.answel.sdk.ui.AnswelStrings
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.*

/** How often an open conversation fetches new messages (the HTTP API has no live updates). */
private const val MESSAGE_POLL_INTERVAL_MS = 3_000L
private const val CONVERSATION_POLL_INTERVAL_MS = 15_000L

/**
 * Full messenger UI composable.
 * Shows conversation list or conversation detail based on state.
 *
 * @param onClose Callback when user wants to close the messenger
 * @param modifier Modifier for the root layout
 * @param initialConversationId Conversation to open directly, for example from a notification
 */
@Composable
fun AnswelMessenger(
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
    initialConversationId: String? = null
) {
    val theme = Answel.theme
    var selectedConversationId by remember { mutableStateOf(initialConversationId) }

    Surface(
        modifier = modifier.fillMaxSize(),
        color = theme.backgroundColor
    ) {
        val conversationId = selectedConversationId
        if (conversationId != null) {
            ConversationDetail(
                conversationId = conversationId,
                onBack = { selectedConversationId = null }
            )
        } else {
            ConversationList(
                onConversationSelected = { selectedConversationId = it },
                onClose = onClose
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ConversationList(
    onConversationSelected: (String) -> Unit,
    onClose: () -> Unit
) {
    val theme = Answel.theme
    val strings = remember { AnswelStrings.forLanguage(Answel.language) }
    val scope = rememberCoroutineScope()
    var conversations by remember { mutableStateOf<List<Conversation>>(emptyList()) }
    var isLoading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) {
        while (true) {
            try {
                val (visitorId, token) = Answel.requireVisitor()
                conversations = Answel.apiClientInternal?.getConversations(visitorId, token) ?: emptyList()
                error = null
            } catch (e: Exception) {
                Logger.w("Conversation list failed", e)
                if (conversations.isEmpty()) error = strings.loadFailed
            } finally {
                isLoading = false
            }
            delay(CONVERSATION_POLL_INTERVAL_MS)
        }
    }

    val startConversation: () -> Unit = {
        scope.launch {
            try {
                val (visitorId, token) = Answel.requireVisitor()
                val id = Answel.apiClientInternal?.createConversation(visitorId, token)
                id?.let(onConversationSelected)
            } catch (e: Exception) {
                Logger.w("Conversation creation failed", e)
                error = strings.loadFailed
            }
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(strings.messages) },
                navigationIcon = {
                    IconButton(onClick = onClose) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = strings.close)
                    }
                },
                actions = {
                    IconButton(onClick = startConversation) {
                        Icon(Icons.Default.Add, contentDescription = strings.newConversation)
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = theme.backgroundColor
                )
            )
        }
    ) { padding ->
        when {
            isLoading -> CenteredBox(padding) {
                CircularProgressIndicator(color = theme.primaryColor)
            }
            error != null && conversations.isEmpty() -> CenteredBox(padding) {
                Text(error ?: strings.loadFailed, color = theme.secondaryTextColor)
            }
            conversations.isEmpty() -> CenteredBox(padding) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(strings.noConversations, color = theme.secondaryTextColor)
                    Spacer(modifier = Modifier.height(16.dp))
                    Button(
                        onClick = startConversation,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = theme.primaryColor,
                            contentColor = theme.onPrimaryColor
                        )
                    ) {
                        Text(strings.startConversation)
                    }
                }
            }
            else -> LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
            ) {
                items(conversations, key = { it.id }) { conversation ->
                    ConversationItem(
                        conversation = conversation,
                        strings = strings,
                        onClick = { onConversationSelected(conversation.id) }
                    )
                }
            }
        }
    }
}

@Composable
private fun CenteredBox(padding: PaddingValues, content: @Composable BoxScope.() -> Unit) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(padding)
            .padding(24.dp),
        contentAlignment = Alignment.Center,
        content = content
    )
}

@Composable
private fun ConversationItem(
    conversation: Conversation,
    strings: AnswelStrings,
    onClick: () -> Unit
) {
    val theme = Answel.theme
    val dateFormat = remember { SimpleDateFormat("MMM d", Locale.getDefault()) }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(16.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = strings.conversation,
                fontWeight = if (conversation.unreadCount > 0) FontWeight.Bold else FontWeight.Normal,
                color = theme.textColor
            )
            conversation.lastMessage?.let {
                Text(
                    text = it,
                    color = theme.secondaryTextColor,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    fontSize = 14.sp
                )
            }
        }
        Column(horizontalAlignment = Alignment.End) {
            if (conversation.lastMessageAt > 0) {
                Text(
                    text = dateFormat.format(Date(conversation.lastMessageAt)),
                    color = theme.secondaryTextColor,
                    fontSize = 12.sp
                )
            }
            if (conversation.unreadCount > 0) {
                Spacer(modifier = Modifier.height(4.dp))
                Box(
                    modifier = Modifier
                        .size(20.dp)
                        .background(theme.primaryColor, CircleShape),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = conversation.unreadCount.toString(),
                        color = theme.onPrimaryColor,
                        fontSize = 12.sp
                    )
                }
            }
        }
    }
    HorizontalDivider()
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ConversationDetail(
    conversationId: String,
    onBack: () -> Unit
) {
    val theme = Answel.theme
    val strings = remember { AnswelStrings.forLanguage(Answel.language) }
    val scope = rememberCoroutineScope()
    var messages by remember { mutableStateOf<List<Message>>(emptyList()) }
    var isLoading by remember { mutableStateOf(true) }
    var messageText by remember { mutableStateOf("") }
    var isSending by remember { mutableStateOf(false) }
    var sendError by remember { mutableStateOf<String?>(null) }
    var refreshTick by remember { mutableIntStateOf(0) }
    val listState = rememberLazyListState()

    suspend fun refresh() {
        val (visitorId, token) = Answel.requireVisitor()
        val api = Answel.apiClientInternal ?: return
        val latest = api.getMessages(conversationId, visitorId, token)
        val hadNew = latest.size != messages.size
        messages = latest
        if (hadNew) {
            try {
                api.markAsRead(conversationId, visitorId, token)
            } catch (e: Exception) {
                Logger.w("Mark as read failed", e)
            }
        }
    }

    LaunchedEffect(conversationId, refreshTick) {
        while (true) {
            try {
                refresh()
            } catch (e: Exception) {
                Logger.w("Message list failed", e)
            } finally {
                isLoading = false
            }
            delay(MESSAGE_POLL_INTERVAL_MS)
        }
    }

    LaunchedEffect(messages.size) {
        if (messages.isNotEmpty()) {
            listState.animateScrollToItem(messages.size - 1)
        }
    }

    val send: () -> Unit = send@{
        val content = messageText.trim()
        if (content.isEmpty() || isSending) return@send
        isSending = true
        sendError = null
        scope.launch {
            try {
                sendMessage(conversationId, content, messages)
                messageText = ""
                refreshTick++
            } catch (e: Exception) {
                Logger.w("Send failed", e)
                sendError = strings.sendFailed
            } finally {
                isSending = false
            }
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(strings.conversation) },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = strings.back)
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = theme.backgroundColor
                )
            )
        },
        bottomBar = {
            Surface(
                shadowElevation = 8.dp,
                color = theme.backgroundColor
            ) {
                // Edge-to-edge windows (target SDK 35) do not resize for the keyboard: follow its insets.
                // The host activity must use adjustResize, not adjustPan, or the screen shifts twice.
                Column(modifier = Modifier.navigationBarsPadding().imePadding()) {
                    sendError?.let {
                        Text(
                            it,
                            color = theme.secondaryTextColor,
                            fontSize = 12.sp,
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp)
                        )
                    }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        OutlinedTextField(
                            value = messageText,
                            onValueChange = { messageText = it },
                            modifier = Modifier.weight(1f),
                            placeholder = { Text(strings.typeMessage) },
                            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                            keyboardActions = KeyboardActions(onSend = { send() }),
                            singleLine = true,
                            shape = RoundedCornerShape(24.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        IconButton(
                            onClick = send,
                            enabled = messageText.isNotBlank() && !isSending
                        ) {
                            Icon(
                                Icons.AutoMirrored.Filled.Send,
                                contentDescription = strings.send,
                                tint = if (messageText.isNotBlank()) theme.primaryColor else theme.secondaryTextColor
                            )
                        }
                    }
                }
            }
        }
    ) { padding ->
        if (isLoading) {
            CenteredBox(padding) {
                CircularProgressIndicator(color = theme.primaryColor)
            }
        } else {
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .padding(horizontal = 16.dp),
                state = listState
            ) {
                item { Spacer(modifier = Modifier.height(8.dp)) }
                items(messages, key = { it.id }) { message ->
                    MessageBubble(message = message, strings = strings)
                    Spacer(modifier = Modifier.height(8.dp))
                }
            }
        }
    }
}

@Composable
private fun MessageBubble(message: Message, strings: AnswelStrings) {
    val theme = Answel.theme
    val isUser = message.senderType == "visitor"
    val bubbleColor = if (isUser) theme.userMessageColor else theme.agentMessageColor
    val textColor = if (isUser) theme.onPrimaryColor else theme.textColor

    Column(
        modifier = Modifier.fillMaxWidth(),
        horizontalAlignment = if (isUser) Alignment.End else Alignment.Start
    ) {
        if (!isUser) {
            Text(
                text = message.senderName ?: strings.support,
                fontSize = 12.sp,
                color = theme.secondaryTextColor,
                modifier = Modifier.padding(bottom = 4.dp)
            )
        }
        Box(
            modifier = Modifier
                .widthIn(max = 280.dp)
                .clip(
                    RoundedCornerShape(
                        topStart = theme.messageBubbleRadius.dp,
                        topEnd = theme.messageBubbleRadius.dp,
                        bottomStart = if (isUser) theme.messageBubbleRadius.dp else 4.dp,
                        bottomEnd = if (isUser) 4.dp else theme.messageBubbleRadius.dp
                    )
                )
                .background(bubbleColor)
                .padding(12.dp)
        ) {
            Text(
                text = message.content,
                color = textColor
            )
        }
    }
}

/**
 * Sends the visitor's message, then asks for the AI reply as the web widget does. If the AI
 * fails, the conversation goes to a human.
 */
private suspend fun sendMessage(conversationId: String, content: String, history: List<Message>) {
    val (visitorId, token) = Answel.requireVisitor()
    val api = Answel.apiClientInternal ?: return
    api.sendMessage(conversationId, visitorId, token, content)

    val aiEnabled = try {
        api.isAiAgentEnabled()
    } catch (e: Exception) {
        false
    }
    if (!aiEnabled) return

    Answel.backgroundScope.launch {
        try {
            api.generateAiResponse(conversationId, visitorId, token, content, history)
        } catch (e: Exception) {
            Logger.w("AI response failed, handing off to a human", e)
            try {
                api.handoffToHuman(conversationId, visitorId, token, "AI generation failed")
            } catch (handoffError: Exception) {
                Logger.w("AI handoff fallback failed", handoffError)
            }
        }
    }
}

private val CircleShape = RoundedCornerShape(50)
