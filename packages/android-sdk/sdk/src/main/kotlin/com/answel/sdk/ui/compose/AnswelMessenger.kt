package com.answel.sdk.ui.compose

import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.ErrorOutline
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
import com.answel.sdk.ui.AnswelThemed
import com.answel.sdk.ui.AnswelTokens
import com.answel.sdk.ui.answelColors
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
    var selectedConversationId by remember { mutableStateOf(initialConversationId) }

    AnswelThemed {
        Surface(
            modifier = modifier.fillMaxSize(),
            color = answelColors().background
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
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ConversationList(
    onConversationSelected: (String) -> Unit,
    onClose: () -> Unit
) {
    val colors = answelColors()
    val strings = remember { AnswelStrings.forLanguage(Answel.language) }
    val scope = rememberCoroutineScope()
    var isCreating by remember { mutableStateOf(false) }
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

    val startConversation: () -> Unit = start@{
        if (isCreating) return@start
        isCreating = true
        scope.launch {
            try {
                val (visitorId, token) = Answel.requireVisitor()
                val id = Answel.apiClientInternal?.createConversation(visitorId, token)
                id?.let(onConversationSelected)
            } catch (e: Exception) {
                Logger.w("Conversation creation failed", e)
                error = strings.loadFailed
            } finally {
                isCreating = false
            }
        }
    }

    Scaffold(
        containerColor = colors.background,
        topBar = {
            AnswelTopBar(
                title = strings.messages,
                navigationIcon = {
                    IconButton(onClick = onClose) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = strings.close)
                    }
                },
                actions = {
                    IconButton(onClick = startConversation) {
                        Icon(Icons.Default.Add, contentDescription = strings.newConversation)
                    }
                }
            )
        }
    ) { padding ->
        when {
            isLoading -> CenteredBox(padding) {
                AnswelSpinner()
            }
            error != null && conversations.isEmpty() -> CenteredBox(padding) {
                AnswelEmptyState(
                    icon = Icons.Outlined.ErrorOutline,
                    message = error ?: strings.loadFailed,
                    iconTint = colors.statusError
                )
            }
            conversations.isEmpty() -> CenteredBox(padding) {
                AnswelEmptyState(
                    icon = Icons.Outlined.ChatBubbleOutline,
                    message = strings.noConversations
                ) {
                    AnswelPillButton(
                        text = strings.startConversation,
                        onClick = startConversation,
                        isLoading = isCreating
                    )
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
    val colors = answelColors()
    val dateFormat = remember { SimpleDateFormat("MMM d", Locale.getDefault()) }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = AnswelTokens.SpaceXl, vertical = AnswelTokens.SpaceLg),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = strings.conversation,
                fontWeight = if (conversation.unreadCount > 0) FontWeight.SemiBold else FontWeight.Medium,
                color = colors.text,
                fontSize = 15.sp
            )
            conversation.lastMessage?.let {
                Spacer(modifier = Modifier.height(2.dp))
                Text(
                    text = it,
                    color = colors.muted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    fontSize = 14.sp
                )
            }
        }
        Spacer(modifier = Modifier.width(AnswelTokens.SpaceLg))
        Column(horizontalAlignment = Alignment.End) {
            if (conversation.lastMessageAt > 0) {
                AnswelLabel(text = dateFormat.format(Date(conversation.lastMessageAt)))
            }
            if (conversation.unreadCount > 0) {
                Spacer(modifier = Modifier.height(AnswelTokens.SpaceXs))
                Box(
                    modifier = Modifier
                        .heightIn(min = 20.dp)
                        .widthIn(min = 20.dp)
                        .background(colors.fill, CircleShape)
                        .padding(horizontal = AnswelTokens.SpaceSm),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = conversation.unreadCount.toString(),
                        color = colors.onFill,
                        style = AnswelTokens.LabelStyle
                    )
                }
            }
        }
    }
    AnswelDivider()
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ConversationDetail(
    conversationId: String,
    onBack: () -> Unit
) {
    val colors = answelColors()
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

    val canSend = messageText.isNotBlank() && !isSending

    Scaffold(
        containerColor = colors.background,
        topBar = {
            AnswelTopBar(
                title = strings.conversation,
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = strings.back)
                    }
                }
            )
        },
        bottomBar = {
            Surface(color = colors.background) {
                // Edge-to-edge windows (target SDK 35) do not resize for the keyboard: follow its insets.
                // The host activity must use adjustResize, not adjustPan, or the screen shifts twice.
                Column(modifier = Modifier.navigationBarsPadding().imePadding()) {
                    AnswelDivider()
                    sendError?.let {
                        Text(
                            it,
                            color = colors.statusError,
                            fontSize = 12.sp,
                            modifier = Modifier.padding(horizontal = AnswelTokens.SpaceXl, vertical = AnswelTokens.SpaceXs)
                        )
                    }
                    OutlinedTextField(
                        value = messageText,
                        onValueChange = { messageText = it },
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = AnswelTokens.SpaceLg, vertical = AnswelTokens.SpaceMd),
                        placeholder = { Text(strings.typeMessage, color = colors.muted) },
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                        keyboardActions = KeyboardActions(onSend = { send() }),
                        singleLine = true,
                        shape = RoundedCornerShape(AnswelTokens.RadiusPanel - 2.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedTextColor = colors.text,
                            unfocusedTextColor = colors.text,
                            focusedContainerColor = colors.background,
                            unfocusedContainerColor = colors.background,
                            focusedBorderColor = colors.borderStrong,
                            unfocusedBorderColor = colors.border,
                            cursorColor = colors.text
                        ),
                        trailingIcon = {
                            // Round send button, filled with the client color when there is text.
                            IconButton(
                                onClick = send,
                                enabled = canSend,
                                modifier = Modifier
                                    .padding(end = AnswelTokens.SpaceXs)
                                    .size(AnswelTokens.IconButtonSize)
                                    .background(if (canSend) colors.fill else colors.surface2, CircleShape)
                            ) {
                                Icon(
                                    Icons.Default.ArrowUpward,
                                    contentDescription = strings.send,
                                    tint = if (canSend) colors.onFill else colors.muted,
                                    modifier = Modifier.size(16.dp)
                                )
                            }
                        }
                    )
                }
            }
        }
    ) { padding ->
        if (isLoading) {
            CenteredBox(padding) {
                AnswelSpinner()
            }
        } else {
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .padding(horizontal = AnswelTokens.SpaceXl),
                state = listState
            ) {
                item { Spacer(modifier = Modifier.height(AnswelTokens.SpaceLg)) }
                items(messages, key = { it.id }) { message ->
                    MessageBubble(message = message, strings = strings)
                    Spacer(modifier = Modifier.height(AnswelTokens.SpaceMd))
                }
            }
        }
    }
}

@Composable
private fun MessageBubble(message: Message, strings: AnswelStrings) {
    val colors = answelColors()
    val isUser = message.senderType == "visitor"
    val isAi = message.senderType == "bot"
    val bubbleColor = if (isUser) colors.userBubble else colors.agentBubble
    val textColor = if (isUser) colors.onUserBubble else colors.text
    // Rounded corners, and a small one at the bottom on the author's side.
    val shape = RoundedCornerShape(
        topStart = colors.bubbleRadius,
        topEnd = colors.bubbleRadius,
        bottomStart = if (isUser) colors.bubbleRadius else AnswelTokens.RadiusBubbleTail,
        bottomEnd = if (isUser) AnswelTokens.RadiusBubbleTail else colors.bubbleRadius
    )

    Column(
        modifier = Modifier.fillMaxWidth(),
        horizontalAlignment = if (isUser) Alignment.End else Alignment.Start
    ) {
        if (!isUser) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.padding(bottom = AnswelTokens.SpaceXs)
            ) {
                AnswelLabel(text = message.senderName ?: strings.support)
                if (isAi) {
                    Spacer(modifier = Modifier.width(AnswelTokens.SpaceSm))
                    AnswelBadge(text = strings.aiBadge, color = colors.accent)
                }
            }
        }
        Box(
            modifier = Modifier
                .widthIn(max = 280.dp)
                .clip(shape)
                .background(bubbleColor)
                .then(if (isUser) Modifier else Modifier.border(1.dp, colors.border, shape))
                .padding(horizontal = AnswelTokens.SpaceLg, vertical = AnswelTokens.SpaceMd + 2.dp)
        ) {
            Text(
                text = message.content,
                color = textColor,
                fontSize = 15.sp,
                lineHeight = 21.sp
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
