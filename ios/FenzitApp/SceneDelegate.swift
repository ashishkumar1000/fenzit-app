import UIKit
import React
import React_RCTAppDelegate
import ReactAppDependencyProvider
import RNBootSplash

// iOS 27 SDK (Xcode 27) requires the UIScene life cycle: an app built with it
// is terminated at launch unless Info.plist declares UIApplicationSceneManifest
// and a scene delegate owns the window. The window and the React Native entry
// point therefore live here, not in AppDelegate. Single scene only
// (UIApplicationSupportsMultipleScenes = false), which is what RN 0.88 supports.
class SceneDelegate: RCTDefaultReactNativeFactoryDelegate, UIWindowSceneDelegate {
  var window: UIWindow?
  var reactNativeFactory: RCTReactNativeFactory?

  func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    guard let windowScene = scene as? UIWindowScene else {
      return
    }

    dependencyProvider = RCTAppDependencyProvider()
    reactNativeFactory = RCTReactNativeFactory(delegate: self)
    window = UIWindow(windowScene: windowScene)

    reactNativeFactory?.startReactNative(
      withModuleName: "FenzitApp",
      in: window,
      connectionOptions: connectionOptions
    )

    // BootSplash needs the React root view itself: under the New Architecture
    // it calls setLoadingView: on it, so a plain UIView (the window) would not
    // do. startReactNative has created it by now, and the static launch
    // storyboard (UILaunchStoryboardName = BootSplash) covers the gap until
    // this runs, so there is no visible flash.
    if let rootView = window?.rootViewController?.view {
      RNBootSplash.initWithStoryboard("BootSplash", rootView: rootView)
    }
  }

  // Links and user activities now arrive at the scene, not the app delegate.
  // Forward them to RCTLinkingManager so React Native's Linking API keeps
  // working. The app opens tel:/mailto: links today, and push taps arrive
  // through RNFB's notification delegate, unaffected by the scene switch.
  func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    RCTLinkingManager.scene(scene, openURLContexts: URLContexts)
  }

  func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
    RCTLinkingManager.scene(scene, continue: userActivity)
  }

  override func bundleURL() -> URL? {
#if DEBUG
    RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
#else
    Bundle.main.url(forResource: "main", withExtension: "jsbundle")
#endif
  }
}
