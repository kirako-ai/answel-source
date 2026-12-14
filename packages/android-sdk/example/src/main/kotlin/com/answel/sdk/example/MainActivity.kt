package com.answel.sdk.example

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.answel.sdk.Answel
import com.answel.sdk.AnswelUser
import com.answel.sdk.ui.compose.AnswelLauncher
import com.answel.sdk.ui.compose.AnswelMessenger
import com.answel.sdk.ui.compose.AnswelHelpCenter
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme {
                MainScreen()
            }
        }
    }
}

@Composable
fun MainScreen() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var showMessenger by remember { mutableStateOf(false) }
    var showHelpCenter by remember { mutableStateOf(false) }
    var isIdentified by remember { mutableStateOf(false) }

    Box(modifier = Modifier.fillMaxSize()) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center
        ) {
            Text(
                text = "answel SDK Example",
                style = MaterialTheme.typography.headlineMedium
            )

            Spacer(modifier = Modifier.height(8.dp))

            Text(text = AnswelExampleApp.status.value, style = MaterialTheme.typography.bodySmall)

            Spacer(modifier = Modifier.height(32.dp))

            Button(
                onClick = {
                    scope.launch {
                        try {
                            // Without userHash the user is not verified (see the SDK README).
                            Answel.identify(
                                AnswelUser(
                                    userId = "example-user",
                                    name = "Example User",
                                    customAttributes = mapOf("plan" to "pro")
                                )
                            )
                            isIdentified = true
                        } catch (e: Exception) {
                            AnswelExampleApp.status.value = "Identify failed: ${e.message}"
                        }
                    }
                },
                enabled = !isIdentified && Answel.isReady
            ) {
                Text(if (isIdentified) "User Identified" else "Identify User")
            }

            Spacer(modifier = Modifier.height(16.dp))

            Button(onClick = { showMessenger = true }) {
                Text("Open Messenger")
            }

            Spacer(modifier = Modifier.height(16.dp))

            Button(onClick = { showHelpCenter = true }) {
                Text("Open Help Center")
            }

            Spacer(modifier = Modifier.height(16.dp))

            Button(onClick = { Answel.present(context) }) {
                Text("Present via Activity")
            }

            Spacer(modifier = Modifier.height(16.dp))

            OutlinedButton(
                onClick = {
                    scope.launch {
                        try {
                            Answel.trackEvent("button_clicked", mapOf("screen" to "main"))
                        } catch (e: Exception) {
                            AnswelExampleApp.status.value = "Event failed: ${e.message}"
                        }
                    }
                }
            ) {
                Text("Track Event")
            }

            Spacer(modifier = Modifier.height(16.dp))

            OutlinedButton(
                onClick = {
                    scope.launch {
                        try {
                            Answel.logout()
                            isIdentified = false
                        } catch (e: Exception) {
                            AnswelExampleApp.status.value = "Logout failed: ${e.message}"
                        }
                    }
                },
                enabled = isIdentified
            ) {
                Text("Logout")
            }
        }

        // Floating launcher button
        AnswelLauncher(
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(16.dp),
            onClick = { showMessenger = true }
        )

        // Full-screen messenger overlay
        if (showMessenger) {
            AnswelMessenger(
                onClose = { showMessenger = false }
            )
        }

        // Full-screen help center overlay
        if (showHelpCenter) {
            AnswelHelpCenter(
                onClose = { showHelpCenter = false },
                onStartConversation = {
                    showHelpCenter = false
                    showMessenger = true
                }
            )
        }
    }
}
