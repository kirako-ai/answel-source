# Not published on CocoaPods trunk (read-only since December 2026). Install with:
#   pod 'AnswelSDK', :git => 'https://github.com/kirako-ai/answel-ios.git', :tag => '1.0.0'
Pod::Spec.new do |s|
  s.name             = 'AnswelSDK'
  s.version          = '1.0.0'
  s.summary          = 'answel customer messaging for iOS apps.'
  s.description      = <<-DESC
    Native iOS SDK for answel: conversations with your team and the AI agent, tickets,
    help center, carousels, user identification, events and push notifications,
    in SwiftUI and UIKit.
  DESC

  s.homepage         = 'https://answel.com'
  s.license          = { :type => 'AGPL-3.0-only', :file => 'LICENSE' }
  s.author           = { 'Kirako' => 'hello@answel.com' }
  s.source           = { :git => 'https://github.com/kirako-ai/answel-ios.git', :tag => s.version.to_s }

  s.ios.deployment_target = '15.0'
  s.swift_version = '5.9'

  s.source_files = 'Sources/AnswelSDK/**/*.swift'

  s.frameworks = 'UIKit', 'SwiftUI', 'UserNotifications', 'Security'
end
