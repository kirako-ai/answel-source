package com.answel.sdk.example

import android.app.Application
import android.util.Log
import androidx.compose.runtime.mutableStateOf
import com.answel.sdk.Answel
import com.answel.sdk.AnswelConfig
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

class AnswelExampleApp : Application() {

    override fun onCreate() {
        super.onCreate()

        // Backend and workspace come from local.properties (see the example README section).
        if (BuildConfig.ANSWEL_CONVEX_URL.isBlank() || BuildConfig.ANSWEL_WORKSPACE_ID.isBlank()) {
            status.value = "Set answel.convexUrl and answel.workspaceId in local.properties"
            return
        }

        CoroutineScope(SupervisorJob() + Dispatchers.Main).launch {
            try {
                Answel.initialize(
                    context = this@AnswelExampleApp,
                    config = AnswelConfig(
                        workspaceId = BuildConfig.ANSWEL_WORKSPACE_ID,
                        convexUrl = BuildConfig.ANSWEL_CONVEX_URL,
                        debug = true
                    )
                )
                status.value = "Connected"
            } catch (e: Exception) {
                Log.e("AnswelExample", "Initialization failed", e)
                status.value = "Initialization failed: ${e.message}"
            }
        }
    }

    companion object {
        val status = mutableStateOf("Connecting...")
    }
}
