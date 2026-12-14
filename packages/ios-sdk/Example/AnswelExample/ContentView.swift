import SwiftUI
import AnswelSDK

struct ContentView: View {
    @EnvironmentObject private var state: ExampleState
    @State private var userId = ""
    @State private var email = ""
    @State private var name = ""
    @State private var eventName = ""
    @State private var message = ""

    var body: some View {
        ZStack {
            NavigationStack {
                Form {
                    Section("Backend") {
                        TextField("https://<deployment>.convex.cloud", text: $state.convexUrl)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .keyboardType(.URL)
                        TextField("Workspace ID", text: $state.workspaceId)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                        Button("Start") { Task { await state.start() } }
                            .disabled(state.isReady)
                        Text(state.status)
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }

                    Section("Messenger") {
                        Button("Open messenger") { Answel.present() }
                        Button("Open tickets") { Answel.presentTickets() }
                        Button("Open help center") { Answel.presentHelpCenter() }
                    }
                    .disabled(!state.isReady)

                    Section("User") {
                        TextField("User ID", text: $userId)
                            .textInputAutocapitalization(.never)
                        TextField("Email", text: $email)
                            .textInputAutocapitalization(.never)
                            .keyboardType(.emailAddress)
                        TextField("Name", text: $name)
                        Button("Identify") { run { try await Answel.identify(user: AnswelUser(userId: userId.nilIfEmpty, email: email.nilIfEmpty, name: name.nilIfEmpty)) } }
                        Button("Log out", role: .destructive) { run { await Answel.logout() } }
                    }
                    .disabled(!state.isReady)

                    Section("Events and push") {
                        TextField("Event name", text: $eventName)
                        Button("Track event") { run { try await Answel.trackEvent(eventName) } }
                            .disabled(eventName.isEmpty)
                        Button("Register for push notifications") { run { try await Answel.registerForPush() } }
                    }
                    .disabled(!state.isReady)

                    if !message.isEmpty {
                        Text(message).font(.footnote)
                    }
                }
                .navigationTitle("answel example")
            }

            if state.isReady {
                AnswelLauncher()
            }
        }
    }

    private func run(_ action: @escaping () async throws -> Void) {
        Task {
            do {
                try await action()
                message = "Done"
            } catch {
                message = error.localizedDescription
            }
        }
    }
}

private extension String {
    var nilIfEmpty: String? {
        let trimmed = trimmingCharacters(in: .whitespaces)
        return trimmed.isEmpty ? nil : trimmed
    }
}
